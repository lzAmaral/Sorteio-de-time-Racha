/**
 * Libera à mão um período pago, para venda por link de pagamento. Mostra o que vai fazer e
 * só grava depois de confirmar.
 *
 * Uso, na raiz: npm run liberar -- <endereço da quadra> <meses> [--remote]
 * O endereço é o fim de /q/…. Sem `--remote`, é o banco local do `npm run dev:api`.
 */
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { registerHooks } from "node:module";
import { extname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

export interface Target {
  id: string;
  name: string;
  city: string;
  /** Fim do último período pago, ou `null` se nunca houve um. */
  paidUntil: number | null;
}

export interface Period {
  id: string;
  startsAt: number;
  endsAt: number;
}

/** Os valores entram no texto do SQL, então o formato é conferido antes. */
export function parseTarget(slug: string | undefined, months: string | undefined) {
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error("Informe o endereço da quadra, como em /q/arena-do-ze: arena-do-ze.");
  }
  if (!months || !/^([1-9]|1[0-2])$/.test(months)) {
    throw new Error("Informe quantos meses liberar, de 1 a 12.");
  }
  return { slug, months: Number(months) };
}

export const targetQuery = (slug: string) =>
  "SELECT id, name, city, (SELECT MAX(ends_at) FROM entitlements WHERE arena_id = arenas.id) " +
  `AS paidUntil FROM arenas WHERE slug = '${slug}'`;

/** Só grava se o prazo ainda for o que foi mostrado na confirmação. */
export const grantQuery = (arena: Target, { id, startsAt, endsAt }: Period, now: number) =>
  "INSERT INTO entitlements (id, arena_id, purchase_id, starts_at, ends_at, created_at) " +
  `SELECT '${id}', '${arena.id}', NULL, ${startsAt}, ${endsAt}, ${now} WHERE ` +
  `(SELECT MAX(ends_at) FROM entitlements WHERE arena_id = '${arena.id}') ` +
  `IS ${arena.paidUntil ?? "NULL"} RETURNING id`;

const formatDate = (instant: number) =>
  new Date(instant).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  });

function query<Row>(sql: string, remote: boolean): Row[] {
  const { status, stdout, stderr } = spawnSync(
    "wrangler",
    ["d1", "execute", "DB", remote ? "--remote" : "--local", "--json", "--command", sql],
    { cwd: join(import.meta.dirname, ".."), encoding: "utf8" },
  );
  if (status !== 0) {
    if (!remote && stdout.includes("no such table")) {
      throw new Error("O banco local ainda não existe. Rode `npm run dev:api` uma vez.");
    }
    throw new Error(`O Wrangler não conseguiu usar o banco:\n${stdout}${stderr}`);
  }
  const [{ results }] = JSON.parse(stdout) as [{ results: Row[] }];
  return results;
}

/** A conta do período é a do core. O Node só a carrega com a extensão no import. */
async function loadPackages() {
  registerHooks({
    resolve: (specifier, context, next) =>
      next(specifier.startsWith(".") && !extname(specifier) ? `${specifier}.ts` : specifier, context),
  });
  const packages = join(import.meta.dirname, "../../../packages");
  const { paidPeriod }: Pick<typeof import("@racha/core"), "paidPeriod"> = await import(
    `${packages}/core/src/subscription.ts`
  );
  const { newId }: Pick<typeof import("@racha/db"), "newId"> = await import(
    `${packages}/db/src/ids.ts`
  );
  return { paidPeriod, newId };
}

async function main() {
  const { values, positionals } = parseArgs({
    options: { remote: { type: "boolean", default: false } },
    allowPositionals: true,
  });
  if (positionals.length > 2) throw new Error("Informe só o endereço da quadra e os meses.");
  const { slug, months } = parseTarget(positionals[0], positionals[1]);
  const { paidPeriod, newId } = await loadPackages();

  const [arena] = query<Target>(targetQuery(slug), values.remote);
  if (!arena) throw new Error(`Nenhuma quadra com o endereço "${slug}".`);
  const now = Date.now();
  const period = {
    id: newId(),
    ...paidPeriod({ paidAt: now, paidUntil: arena.paidUntil, months }),
  };
  console.log(
    [
      "",
      `Banco:       ${values.remote ? "PRODUÇÃO" : "local"}`,
      `Quadra:      ${arena.name} (${arena.city})`,
      `Paga até:    ${arena.paidUntil === null ? "nunca pagou" : formatDate(arena.paidUntil)}`,
      `Vai liberar: ${months} ${months === 1 ? "mês" : "meses"}, de ` +
        `${formatDate(period.startsAt)} até ${formatDate(period.endsAt)}`,
      "",
    ].join("\n"),
  );
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await Promise.race([
    terminal.question(`Para confirmar, digite o endereço da quadra (${slug}): `),
    once(terminal, "close").then(() => ""), // entrada fechada sem resposta
  ]);
  terminal.close();
  if (answer.trim() !== slug) {
    console.log("Cancelado. Nada foi gravado.");
    return;
  }
  if (query(grantQuery(arena, period, now), values.remote).length === 0) {
    throw new Error("O prazo da quadra mudou agora há pouco. Nada foi gravado; rode de novo.");
  }
  console.log(`Liberado até ${formatDate(period.endsAt)}.`);
}

// Só ao rodar o comando; nos testes, este arquivo é importado.
if (process.argv[1] === import.meta.filename) {
  try {
    await main();
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
