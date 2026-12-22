import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTestHarness, experimental_readRawConfig } from "wrangler";
import type { Bindings } from "../../src/env";

const root = join(import.meta.dirname, "../..");

/**
 * Todas as variáveis do `.dev.vars`, vazias. Sem isto, o teste usaria as da máquina de quem
 * roda: o resultado mudaria, e a chave da AbacatePay poderia ser a de verdade.
 */
const NO_SECRETS = Object.fromEntries(
  Array.from(
    readFileSync(join(root, ".dev.vars.example"), "utf8").matchAll(/^\w+(?==)/gm),
    ([name]) => [name, ""],
  ),
);

/**
 * Sobe o Worker de verdade (workerd), com o wrangler.jsonc de produção e um D1 local
 * vazio, já migrado. O banco vive só durante o teste e não é o do `npm run dev:api`.
 * `limitPeriod` encurta a janela dos limites por aparelho, para um teste ver a contagem voltar.
 */
export async function startWorker({
  useBuild = false,
  vars = {},
  limitPeriod = 60,
}: { useBuild?: boolean; vars?: Record<string, string>; limitPeriod?: 10 | 60 } = {}) {
  const site = useBuild
    ? join(root, "../web/out")
    : mkdtempSync(join(tmpdir(), "racha-site-"));
  if (!useBuild) cpSync(join(root, "test/fixtures/site"), site, { recursive: true });
  execFileSync("node", [join(root, "scripts/generate-headers.mjs"), site]);

  const { rawConfig } = experimental_readRawConfig({
    config: join(root, "wrangler.jsonc"),
  });
  const server = createTestHarness({
    root,
    workers: [
      {
        config: {
          ...rawConfig,
          build: undefined,
          ratelimits: rawConfig.ratelimits?.map(({ simple, ...limit }) => ({
            ...limit,
            simple: { ...simple, period: limitPeriod },
          })),
          assets: { ...rawConfig.assets, directory: site },
        },
        secrets: { ...NO_SECRETS, ...vars },
      },
    ],
  });
  await server.listen();
  const worker = server.getWorker<Bindings>();
  await worker.applyD1Migrations("DB");

  return {
    fetch: server.fetch,
    scheduled: worker.scheduled,
    env: await worker.getEnv(),
    async close() {
      await server.close();
      if (!useBuild) rmSync(site, { recursive: true });
    },
  };
}

export type TestWorker = Awaited<ReturnType<typeof startWorker>>;
