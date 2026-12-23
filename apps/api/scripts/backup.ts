/**
 * Copia o banco para um arquivo no computador e confere a cópia, restaurando-a em um banco
 * temporário. Não altera o banco.
 *
 * Uso, na raiz: npm run backup -- [--remote] [--pasta <pasta>]
 * Sem `--remote`, é o banco local do `npm run dev:api`. A pasta padrão é ~/VaiTerRacha-backups.
 *
 * O arquivo tem nome e telefone de clientes. Por isso, só o usuário do computador o lê, ele não
 * pode ficar dentro de um repositório e é apagado depois de 30 dias.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { queryDb, wrangler } from "./d1.ts";

/** Quantas linhas cada tabela tem. */
export type Counts = Record<string, number>;

const KEEP_DAYS = 30;

const TABLES_QUERY =
  "SELECT name FROM sqlite_master WHERE type = 'table' " +
  "AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY name";

/** Uma linha só, com uma coluna por tabela: o D1 não aceita `UNION` de muitas consultas. */
const countQuery = (tables: readonly string[]) =>
  `SELECT ${tables.map((name) => `(SELECT COUNT(*) FROM "${name}") AS "${name}"`).join(", ")}`;

function countRows(query: <Row>(sql: string) => Row[]): Counts {
  const tables = query<{ name: string }>(TABLES_QUERY).map(({ name }) => name);
  return tables.length === 0 ? {} : { ...query<Counts>(countQuery(tables))[0] };
}

/** Restaura a cópia em um banco na memória e devolve o que ela tem. Falha se não restaurar. */
export function restore(sql: string): Counts {
  const db = new DatabaseSync(":memory:");
  try {
    // Como o D1 faz ao importar: tudo ou nada, conferindo as ligações entre tabelas no fim.
    db.exec(`BEGIN;\n${sql}\nCOMMIT;`);
    const [integrity] = db.prepare("PRAGMA integrity_check").all();
    if (integrity?.integrity_check !== "ok") throw new Error("o conteúdo está corrompido");
    return countRows(<Row>(query: string) => db.prepare(query).all() as Row[]);
  } catch (error) {
    throw new Error(`A cópia não restaura: ${(error as Error).message}.`);
  } finally {
    db.close();
  }
}

/**
 * Confere a cópia com a contagem feita antes e depois dela. O site continua no ar, então cada
 * tabela pode ter mudado no meio: vale qualquer número entre os dois.
 */
export function assertComplete(copy: Counts, before: Counts, after: Counts): void {
  if (Object.keys(before).length === 0) throw new Error("O banco está sem tabelas.");
  for (const [table, start] of Object.entries(before)) {
    const end = after[table] ?? start;
    const rows = copy[table];
    if (rows === undefined || rows < Math.min(start, end) || rows > Math.max(start, end)) {
      throw new Error(
        `A cópia não bate com o banco: "${table}" tem ${rows ?? "nenhuma tabela"} na cópia e ` +
          `${start} no banco. Rode de novo.`,
      );
    }
  }
}

/** O repositório que contém a pasta, ou nulo. Um commit sem querer publicaria os telefones. */
export function repositoryOf(folder: string): string | null {
  for (let current = resolve(folder); ; current = dirname(current)) {
    if (existsSync(join(current, ".git"))) return current;
    if (current === dirname(current)) return null;
  }
}

const prefix = (remote: boolean) => `vaiterracha-${remote ? "producao" : "local"}-`;

export const fileName = (now: number, remote: boolean) =>
  `${prefix(remote)}${new Date(now).toISOString().slice(0, 16).replace(":", "")}Z.sql`;

/**
 * As cópias vencidas do mesmo banco: copiar o local não apaga as de produção. Só reconhece
 * arquivo com o nome que este comando dá.
 */
export const expiredCopies = (names: readonly string[], now: number, remote: boolean): string[] =>
  names.filter((name) => {
    if (!name.startsWith(prefix(remote))) return false;
    const [, day, hour, minute] =
      /^(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})Z\.sql$/.exec(name.slice(prefix(remote).length)) ?? [];
    return !!day && Date.parse(`${day}T${hour}:${minute}Z`) < now - KEEP_DAYS * 24 * 3_600_000;
  });

/**
 * O banco em SQL: primeiro a estrutura, depois os dados. O arquivo único do Wrangler intercala os
 * dois e não restaura: ele grava em `session` antes de criar `user`, a que ela se liga
 * (https://github.com/cloudflare/workers-sdk/issues/5683).
 */
function exportDb(folder: string, remote: boolean): string {
  const parts = mkdtempSync(join(folder, ".copiando-"));
  try {
    return ["--no-data", "--no-schema"]
      .map((part) => {
        const output = join(parts, `${part}.sql`);
        const target = remote ? "--remote" : "--local";
        wrangler(
          ["d1", "export", "DB", target, part, "--skip-confirmation", "--output", output],
          "O Wrangler não conseguiu copiar o banco",
        );
        return readFileSync(output, "utf8");
      })
      .join("\n");
  } finally {
    rmSync(parts, { recursive: true, force: true });
  }
}

function main() {
  const { values } = parseArgs({
    options: { remote: { type: "boolean", default: false }, pasta: { type: "string" } },
  });
  const { remote } = values;
  // O npm muda para a pasta da API; `INIT_CWD` é de onde a pessoa rodou o comando.
  const folder = values.pasta
    ? resolve(process.env.INIT_CWD ?? ".", values.pasta)
    : join(homedir(), "VaiTerRacha-backups");
  const repository = repositoryOf(folder);
  if (repository) {
    throw new Error(`A cópia tem dados de clientes e não pode ficar em um repositório (${repository}).`);
  }
  const isNew = !existsSync(folder);
  mkdirSync(folder, { recursive: true, mode: 0o700 });

  // O Wrangler e o Node criam os arquivos já fechados para outros usuários do computador.
  process.umask(0o077);
  const count = () => countRows(<Row>(sql: string) => queryDb<Row>(sql, remote));
  const before = count();
  const sql = exportDb(folder, remote);
  const copy = restore(sql);
  assertComplete(copy, before, count());

  const now = Date.now();
  const path = join(folder, fileName(now, remote));
  writeFileSync(path, sql);

  const expired = expiredCopies(readdirSync(folder), now, remote);
  for (const name of expired) rmSync(join(folder, name));

  const rows = Object.entries(copy).map(
    ([table, total]) => `  ${table.padEnd(20)}${String(total).padStart(8)}`,
  );
  console.log(
    [
      `\nCópia do banco ${remote ? "de PRODUÇÃO" : "local"}, restaurada e conferida:`,
      `  ${path}\n`,
      ...rows,
      ...(expired.length > 0
        ? [`\nApagadas ${expired.length} com mais de ${KEEP_DAYS} dias: ${expired.join(", ")}`]
        : []),
      ...(isNew ? ["\nO arquivo tem nome e telefone de clientes. Não mande para ninguém."] : []),
    ].join("\n"),
  );
}

// Só ao rodar o comando; nos testes, este arquivo é importado.
if (process.argv[1] === import.meta.filename) {
  try {
    main();
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
