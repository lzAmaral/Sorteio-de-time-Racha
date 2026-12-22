/**
 * Confere quem importa quem (ADR-0008) e sai com erro se alguém furar uma fronteira. Lê o
 * código com o TypeScript, então pega também `import type`, `export from`, `import()` e
 * `require()`.
 *
 * Uso: node scripts/check-boundaries.mjs [raiz do repositório]
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = process.argv[2] ?? fileURLToPath(new URL("../../..", import.meta.url));

const IGNORED = new Set(["node_modules", ".next", ".wrangler", "out", "dist", "coverage"]);
const MODULE = /^apps\/api\/src\/modules\/([^/]+)(?:\/(.+))?$/;
const TABLES = /^packages\/db\/src\/schema\/([^/]+)$/;

/** O que cada parte do repositório pode importar das outras, além dela mesma. */
const ALLOWED = {
  "packages/core": [],
  "packages/contracts": ["packages/core"],
  "packages/db": ["packages/core"],
  "apps/web": ["packages/core", "packages/contracts"],
  "apps/api": ["packages/core", "packages/contracts", "packages/db"],
};

/** Devolve o motivo da proibição, ou `undefined` se o import é permitido. */
function violation(from, to) {
  const [source, target] = [partOf(from), partOf(to)];
  if (source !== target) {
    if (!ALLOWED[source]) return `"${source}" não está em ALLOWED (check-boundaries.mjs)`;
    if (!ALLOWED[source].includes(target)) return `${source} não pode importar ${target}`;
  }
  // Os testes da API montam cenários com tabelas de vários módulos.
  if (!from.startsWith("apps/api/src/")) return undefined;

  const ownModule = MODULE.exec(from)?.[1];
  const [, otherModule, file] = MODULE.exec(to) ?? [];
  if (otherModule && otherModule !== ownModule && file && file !== "index") {
    return `use só o index.ts do módulo "${otherModule}"`;
  }
  const tables = TABLES.exec(to)?.[1];
  if (tables && tables !== ownModule) {
    return tables === "index"
      ? "a API importa tabelas por módulo, em @racha/db/<módulo>"
      : `as tabelas de "${tables}" são só desse módulo; use uma função do index.ts dele`;
  }
  return undefined;
}

/** "apps/web/app/page.tsx" → "apps/web" */
const partOf = (path) => path.split("/").slice(0, 2).join("/");

/** Nome do pacote (`@racha/db`) → pasta (`packages/db`). */
const packages = new Map(
  ["apps", "packages"].flatMap((group) =>
    subfolders(group).map((name) => [`@racha/${name}`, `${group}/${name}`]),
  ),
);

function subfolders(group) {
  if (!existsSync(join(root, group))) return [];
  return readdirSync(join(root, group), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

/**
 * Caminho do import a partir da raiz, sem extensão; `undefined` se for pacote de fora. Não
 * depende de o arquivo existir, para nenhum import escapar por não ter sido encontrado.
 */
function resolve(from, specifier) {
  let path;
  if (specifier.startsWith(".")) {
    path = posix.join(posix.dirname(from), specifier);
  } else if (specifier.startsWith("@/") && from.startsWith("apps/web/")) {
    path = posix.join("apps/web", specifier.slice(2));
  } else {
    const [scope, name, ...rest] = specifier.split("/");
    if (scope !== "@racha") return undefined;
    const folder = packages.get(`${scope}/${name}`) ?? `packages/${name}`;
    // `@racha/db/arenas` aponta para o schema (campo "exports" do pacote).
    const inside = name === "db" && rest.length > 0 && rest[0] !== "src" ? "src/schema" : "";
    path = posix.join(folder, inside, ...(rest[0] === "schema" ? ["index"] : rest));
  }
  return path.replace(/\.[cm]?[jt]sx?$/, "");
}

/** Todos os módulos citados em um arquivo, com a linha de cada um. */
function importsOf(path) {
  const text = readFileSync(join(root, path), "utf8");
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false);
  const found = [];
  const visit = (node) => {
    let specifier;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      specifier = node.moduleSpecifier;
    } else if (ts.isImportTypeNode(node)) {
      specifier = node.argument.literal;
    } else if (ts.isExternalModuleReference(node)) {
      specifier = node.expression;
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        node.expression.text === "require")
    ) {
      specifier = node.arguments[0];
    }
    if (specifier && ts.isStringLiteralLike(specifier)) {
      const { line } = file.getLineAndCharacterOfPosition(specifier.pos);
      found.push({ specifier: specifier.text, line: line + 1 });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

function sourceFiles(folder) {
  return readdirSync(join(root, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = posix.join(folder, entry.name);
    if (entry.isDirectory()) return IGNORED.has(entry.name) ? [] : sourceFiles(path);
    return /\.[cm]?[jt]sx?$/.test(entry.name) ? [path] : [];
  });
}

const files = [...packages.values()].flatMap(sourceFiles);
const problems = files.flatMap((path) =>
  importsOf(path).flatMap(({ specifier, line }) => {
    const target = resolve(path, specifier);
    const reason = target && violation(path, target);
    return reason ? [`${path}:${line} importa "${specifier}": ${reason}`] : [];
  }),
);

if (files.length === 0) problems.push(`Nenhum arquivo encontrado em ${root}`);
if (problems.length > 0) {
  console.error(`Fronteiras entre módulos (docs/decisoes/ADR-0008):\n${problems.join("\n")}`);
  process.exit(1);
}
console.log(`Fronteiras entre módulos: ${files.length} arquivos conferidos.`);
