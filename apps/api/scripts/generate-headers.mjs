/**
 * Grava o `_headers` na pasta do site estático. O Wrangler roda este script antes
 * de `dev` e `deploy` (`build.command` no wrangler.jsonc).
 *
 * Uso: node scripts/generate-headers.mjs [pasta do site]
 */
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { SECURITY_HEADERS } from "../src/security-headers.ts";

const site =
  process.argv[2] ?? fileURLToPath(new URL("../../web/out", import.meta.url));

if (!existsSync(join(site, "index.html"))) {
  console.error(
    `Site estático não encontrado em ${site}. Rode "npm run build" na raiz antes.`,
  );
  process.exit(1);
}

const lines = [
  "/*",
  ...Object.entries(SECURITY_HEADERS).map(
    ([name, value]) => `  ${name}: ${value}`,
  ),
  // O Next gera este PNG sem extensão. Sem o tipo declarado, o `nosniff` pode
  // tirar a imagem da prévia do link no WhatsApp.
  "/opengraph-image",
  "  Content-Type: image/png",
  "",
];
writeFileSync(join(site, "_headers"), lines.join("\n"));
