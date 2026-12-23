/**
 * Grava o `_headers` na pasta do site estático. O Wrangler roda este script antes
 * de `dev` e `deploy` (`build.command` no wrangler.jsonc), sempre depois do build do
 * Next: os hashes da CSP saem do HTML que vai ao ar.
 *
 * Uso: node scripts/generate-headers.mjs [pasta do site]
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { pageCsp, SECURITY_HEADERS } from "../src/security-headers.ts";

const site =
  process.argv[2] ?? fileURLToPath(new URL("../../web/out", import.meta.url));

if (!existsSync(join(site, "index.html"))) {
  console.error(
    `Site estático não encontrado em ${site}. Rode "npm run build" na raiz antes.`,
  );
  process.exit(1);
}

/** Limites da Cloudflare: o que passa deles é ignorado, e a página ficaria sem proteção. */
const MAX_RULES = 100;
const MAX_LINE = 2_000;

/** Hash de cada script embutido. Bloco de dados (JSON-LD) não executa e não precisa. */
function scriptHashes(file) {
  const html = readFileSync(join(site, file), "utf8");
  return [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([, attributes]) => !/\bsrc=|\btype="application\/(ld\+)?json"/i.test(attributes))
    .map(([, , code]) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`);
}

const csp = (...files) => pageCsp([...new Set(files.flatMap(scriptHashes))]);

/*
 * As regras valem em ordem alfabética do caminho, e valor repetido é somado, o que juntaria
 * duas CSPs. Por isso cada página tira a de `/*` antes de pôr a dela. A home não consegue:
 * `/` vem antes de `/*`. Então `/*` vale para ela e para o 404, que atende qualquer endereço.
 */
const pages = readdirSync(site, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".html") && !["index.html", "404.html"].includes(file))
  .map((file) => ({ file, path: `/${file.replace(/(^|\/)index\.html$|\.html$/, "$1")}` }));

// Não ponha cache longo em `/_next/static/*`: a regra vale também para o 404, e o arquivo pedido
// no meio de uma publicação ficaria guardado como erro no aparelho.
const rules = [
  ["/*", ...Object.entries({
    ...SECURITY_HEADERS,
    "Content-Security-Policy": csp("index.html", "404.html"),
  }).map(([name, value]) => `${name}: ${value}`)],
  // O Next gera este PNG sem extensão. Sem o tipo declarado, o `nosniff` pode
  // tirar a imagem da prévia do link no WhatsApp.
  ["/opengraph-image", "Content-Type: image/png"],
  ...pages.map(({ file, path }) => [
    path,
    "! Content-Security-Policy",
    `Content-Security-Policy: ${csp(file)}`,
  ]),
].sort(([a], [b]) => (a < b ? -1 : 1));

const tooLong = rules.find((lines) => lines.some((line) => line.length + 2 > MAX_LINE));
if (tooLong || rules.length > MAX_RULES) {
  console.error(
    tooLong
      ? `A CSP de ${tooLong[0]} passou de ${MAX_LINE} caracteres, o limite da Cloudflare: há scripts embutidos demais na página.`
      : `O site tem mais de ${MAX_RULES} páginas, o limite de regras do _headers.`,
  );
  process.exit(1);
}

writeFileSync(
  join(site, "_headers"),
  rules.map(([path, ...lines]) => [path, ...lines.map((line) => `  ${line}`), ""].join("\n")).join(""),
);
