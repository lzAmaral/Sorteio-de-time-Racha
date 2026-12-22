import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { generateSQLiteDrizzleJson, generateSQLiteMigration } from "drizzle-kit/api";
import { expect, it } from "vitest";
import * as schema from "../src/schema";

it("toda mudança no schema tem migration", async () => {
  const meta = join(import.meta.dirname, "../migrations/meta");
  const latest = readdirSync(meta)
    .filter((file) => file.endsWith("_snapshot.json"))
    .sort()
    .at(-1)!;
  const applied = JSON.parse(readFileSync(join(meta, latest), "utf8"));
  const current = await generateSQLiteDrizzleJson(schema);

  // Falhou aqui? Rode `npm run db:generate` e envie os arquivos criados.
  expect(await generateSQLiteMigration(applied, current)).toEqual([]);
});
