import { spawnSync } from "node:child_process";
import { join } from "node:path";

/** Roda o Wrangler na pasta da API, sem perguntas, e devolve o que ele escreveu. */
export function wrangler(args: readonly string[], failure: string): string {
  const { status, stdout, stderr } = spawnSync("wrangler", args, {
    cwd: join(import.meta.dirname, ".."),
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (status === 0) return stdout;
  if (args.includes("--local") && `${stdout}`.includes("no such table")) {
    throw new Error("O banco local ainda não existe. Rode `npm run dev:api` uma vez.");
  }
  throw new Error(`${failure}:\n${stdout ?? ""}${stderr ?? ""}`);
}

/** Consulta o banco de produção ou o local do `npm run dev:api`. */
export function queryDb<Row>(sql: string, remote: boolean): Row[] {
  const target = remote ? "--remote" : "--local";
  const output = wrangler(
    ["d1", "execute", "DB", target, "--json", "--command", sql],
    "O Wrangler não conseguiu usar o banco",
  );
  const [{ results }] = JSON.parse(output) as [{ results: Row[] }];
  return results;
}
