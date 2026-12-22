import { defineConfig } from "drizzle-kit";

/** Só gera arquivos SQL. Quem aplica é o `wrangler d1 migrations`, local e remoto. */
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/schema/index.ts",
  out: "./migrations",
});
