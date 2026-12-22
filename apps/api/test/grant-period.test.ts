import { createDb, newId } from "@racha/db";
import type { Db } from "@racha/db";
import { entitlements } from "@racha/db/schema";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { grantQuery, parseTarget, targetQuery } from "../scripts/grant-period";
import type { Target } from "../scripts/grant-period";
import { arenaPaidUntil } from "../src/modules/billing";
import { seedArena } from "./support/seed";
import { startWorker } from "./support/worker";
import type { TestWorker } from "./support/worker";

const NOW = Date.UTC(2027, 0, 5, 13);
const DAY = 24 * 60 * 60_000;

describe("SQL da liberação manual", () => {
  let server: TestWorker;
  let db: Db;

  beforeAll(async () => {
    server = await startWorker();
    db = createDb(server.env.DB);
  }, 60_000);
  afterAll(() => server.close());

  const run = async <Row>(sql: string) => (await server.env.DB.prepare(sql).all<Row>()).results;
  const grant = (arena: Target, startsAt: number) =>
    run(grantQuery(arena, { id: newId(), startsAt, endsAt: startsAt + 30 * DAY }, NOW));

  it("grava uma vez: se o prazo mudou desde a confirmação, não grava", async () => {
    const { arenaId } = await seedArena(db);
    const read = async () => (await run<Target>(targetQuery(`arena-${arenaId}`)))[0]!;
    const before = await read();
    expect(before).toEqual({
      id: arenaId,
      name: "Arena Teste",
      city: "São Paulo",
      paidUntil: null,
    });

    expect(await grant(before, NOW)).toHaveLength(1);
    expect(await grant(before, NOW)).toEqual([]);
    expect(await arenaPaidUntil(db, arenaId)).toBe(NOW + 30 * DAY);

    expect(await grant(await read(), NOW + 30 * DAY)).toHaveLength(1);
    expect(await arenaPaidUntil(db, arenaId)).toBe(NOW + 60 * DAY);
    expect(await db.select().from(entitlements)).toMatchObject([
      { arenaId, purchaseId: null },
      { arenaId, purchaseId: null },
    ]);
  });
});

it.each([
  [undefined, "1"],
  ["arena'; DROP TABLE arenas; --", "1"],
  ["Arena", "1"],
  ["arena", undefined],
  ["arena", "0"],
  ["arena", "13"],
  ["arena", "1.5"],
])("recusa quadra %j com %j meses", (slug, months) => {
  expect(() => parseTarget(slug, months)).toThrow("Informe");
});

describe("comando", () => {
  // Um `wrangler` de mentira no PATH: anota o que recebeu e responde sempre a mesma quadra.
  const folder = mkdtempSync(join(tmpdir(), "racha-liberar-"));
  const log = join(folder, "chamadas");
  const row = { id: "a".repeat(25), name: "Arena do Zé", city: "Santos", paidUntil: null };
  writeFileSync(
    join(folder, "wrangler"),
    `#!/bin/sh\necho "$@" >> "${log}"\necho '${JSON.stringify([{ results: [row] }])}'\n`,
  );
  chmodSync(join(folder, "wrangler"), 0o755);
  afterAll(() => rmSync(folder, { recursive: true }));

  const command = (args: string[], input: string) => {
    writeFileSync(log, "");
    const { status, stdout } = spawnSync(
      process.execPath,
      [join(import.meta.dirname, "../scripts/grant-period.ts"), ...args],
      { input, encoding: "utf8", env: { ...process.env, PATH: `${folder}:${process.env.PATH}` } },
    );
    return { status, stdout, calls: readFileSync(log, "utf8").trim().split("\n") };
  };

  it("mostra o que vai fazer e grava depois da confirmação", () => {
    const { status, stdout, calls } = command(["arena-do-ze", "3"], "arena-do-ze\n");
    expect(status).toBe(0);
    expect(stdout).toContain("Arena do Zé (Santos)");
    expect(stdout).toContain("nunca pagou");
    expect(stdout).toContain("Vai liberar: 3 meses");
    expect(stdout).toContain("Liberado até");
    expect(calls).toHaveLength(2);
    expect(calls[1]).toContain("INSERT INTO entitlements");
    expect(calls.every((call) => call.startsWith("d1 execute DB --local"))).toBe(true);
  });

  it.each([["resposta errada", "sim\n"], ["sem resposta", ""]])(
    "%s: não grava nada",
    (_case, input) => {
      const { stdout, calls } = command(["arena-do-ze", "1", "--remote"], input);
      expect(stdout).toContain("PRODUÇÃO");
      expect(stdout).toContain("Nada foi gravado");
      expect(calls).toHaveLength(1);
      expect(calls[0]).toContain("--remote");
      expect(calls[0]).not.toContain("INSERT");
    },
  );
});
