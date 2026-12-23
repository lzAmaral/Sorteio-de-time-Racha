import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assertComplete, expiredCopies, fileName, repositoryOf, restore } from "../scripts/backup";

const MIGRATIONS = join(import.meta.dirname, "../../../packages/db/migrations");
const STRUCTURE = readdirSync(MIGRATIONS)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => readFileSync(join(MIGRATIONS, name), "utf8"))
  .join("\n");

const NAME = `Zé d'Ávila "10"; DROP TABLE user;--\n⚽️`;
/** Na ordem do Wrangler, a alfabética: a sessão vem antes da conta a que se liga. */
const DATA = `PRAGMA defer_foreign_keys=TRUE;
INSERT INTO "session" ("id","expires_at","token","user_id") VALUES('s1',1,'t1','u1');
INSERT INTO "user" ("id","name","email") VALUES('u1','${NAME.replaceAll("'", "''")}','a@example.com');
INSERT INTO "usage_events" ("id","name","created_at") VALUES('e1','oferta_vista',1);`;

describe("conferência da cópia", () => {
  it("restaura a estrutura de produção com os dados e conta as linhas", () => {
    expect(restore(`${STRUCTURE}\n${DATA}`)).toMatchObject({
      user: 1,
      session: 1,
      usage_events: 1,
      bookings: 0,
    });
  });

  it.each([
    ["linha ligada a algo que não veio", DATA.replace(/INSERT INTO "user".*\n.*\n/, "")],
    ["arquivo cortado no meio de um comando", DATA.slice(0, -20)],
    ["tabela que não existe", `${DATA}\nINSERT INTO nada VALUES(1);`],
  ])("recusa %s", (_case, data) => {
    expect(() => restore(`${STRUCTURE}\n${data}`)).toThrow("A cópia não restaura");
  });

  it("aceita o que mudou no banco durante a cópia, e só isso", () => {
    const check = (copy: number, before: number, after: number) => () =>
      assertComplete({ bookings: copy }, { bookings: before }, { bookings: after });
    expect(check(5, 5, 5)).not.toThrow();
    expect(check(6, 5, 7)).not.toThrow();
    expect(check(4, 5, 3)).not.toThrow();
    expect(check(4, 5, 7)).toThrow('"bookings" tem 4 na cópia e 5 no banco');
    expect(check(8, 5, 7)).toThrow("não bate");
    expect(() => assertComplete({}, { bookings: 0 }, { bookings: 0 })).toThrow("nenhuma tabela");
    expect(() => assertComplete({}, {}, {})).toThrow("sem tabelas");
  });
});

it("só apaga cópia do mesmo banco com mais de 30 dias", () => {
  const now = Date.UTC(2027, 0, 31, 12);
  const old = fileName(Date.UTC(2027, 0, 1, 11, 59), true);
  expect(old).toBe("vaiterracha-producao-2027-01-01T1159Z.sql");
  const names = [
    old,
    fileName(Date.UTC(2027, 0, 1, 12), true),
    fileName(Date.UTC(2026, 0, 1), false),
    "vaiterracha-producao-antes-da-mudanca.sql",
    `${old}.bak`,
    "fotos-2020-01-01T0000Z.sql",
  ];
  expect(expiredCopies(names, now, true)).toEqual([old]);
});

describe("comando", () => {
  let folder: string;
  let copies: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "racha-backup-"));
    copies = join(folder, "copias");
  });
  afterEach(() => rmSync(folder, { recursive: true }));

  /** Um `wrangler` de mentira no PATH: exporta `data` de um banco que tem as linhas de `DATA`. */
  const command = (data: string, ...args: string[]) => {
    const files = { "--no-data": join(folder, "estrutura"), "--no-schema": join(folder, "dados") };
    writeFileSync(files["--no-data"], STRUCTURE);
    writeFileSync(files["--no-schema"], data);
    writeFileSync(join(folder, "banco"), `${STRUCTURE}\n${DATA}`);
    writeFileSync(
      join(folder, "wrangler"),
      `#!${process.execPath}
      const { copyFileSync, readFileSync, appendFileSync } = require("node:fs");
      const args = process.argv.slice(2);
      appendFileSync(${JSON.stringify(join(folder, "chamadas"))}, args.join(" ") + "\\n");
      if (args[1] === "export") {
        const files = ${JSON.stringify(files)};
        copyFileSync(files[args.find((arg) => files[arg])], args.at(-1));
      } else {
        const db = new (require("node:sqlite").DatabaseSync)(":memory:");
        db.exec("BEGIN;" + readFileSync(${JSON.stringify(join(folder, "banco"))}, "utf8") + "COMMIT;");
        console.log(JSON.stringify([{ results: db.prepare(args.at(-1)).all() }]));
      }`,
      { mode: 0o755 },
    );
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [join(import.meta.dirname, "../scripts/backup.ts"), "--pasta", copies, ...args],
      { encoding: "utf8", env: { ...process.env, PATH: `${folder}:${process.env.PATH}` } },
    );
    return { status, stdout, stderr };
  };

  it("guarda a cópia conferida, fechada para outros usuários do computador", () => {
    const { status, stdout } = command(DATA, "--remote");
    expect(status).toBe(0);
    expect(stdout).toContain("PRODUÇÃO");
    const [name, ...others] = readdirSync(copies);
    expect(others).toEqual([]);
    expect(name).toMatch(/^vaiterracha-producao-/);
    expect(restore(readFileSync(join(copies, name!), "utf8"))).toMatchObject({ user: 1 });
    expect(statSync(join(copies, name!)).mode & 0o077).toBe(0);
    expect(statSync(copies).mode & 0o077).toBe(0);
    const calls = readFileSync(join(folder, "chamadas"), "utf8").trim().split("\n");
    expect(calls.every((call) => call.includes("--remote"))).toBe(true);
  });

  it("não deixa arquivo nem apaga as antigas quando a cópia vem incompleta", () => {
    mkdirSync(copies);
    const old = fileName(Date.UTC(2020, 0, 1), false);
    writeFileSync(join(copies, old), "");
    const { status, stderr } = command(DATA.replace(/\n.*usage_events.*$/, ""));
    expect(status).toBe(1);
    expect(stderr).toContain('"usage_events" tem 0 na cópia e 1 no banco');
    expect(readdirSync(copies)).toEqual([old]);
  });

  it("recusa pasta dentro de um repositório antes de copiar", () => {
    mkdirSync(join(folder, ".git"));
    expect(repositoryOf(join(copies, "ainda", "nao", "existe"))).toBe(folder);
    const { status, stderr } = command(DATA);
    expect(status).toBe(1);
    expect(stderr).toContain("não pode ficar em um repositório");
    expect(readdirSync(folder)).not.toContain("chamadas");
  });
});
