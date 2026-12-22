/**
 * Mostra o funil de um dia, no horário de Brasília. Só lê o banco.
 *
 * Uso, na raiz: npm run funil -- [AAAA-MM-DD] [--remote]
 * Sem data, é hoje. Sem `--remote`, é o banco local do `npm run dev:api`.
 */
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { UsageEventInput, UsageEventName } from "@racha/contracts";

// O Node não carrega os pacotes do repositório, só os tipos deles. O `Record` faz o
// typecheck falhar se um evento ou origem do contrato faltar aqui.

/** Na ordem do funil. */
const EVENTS: Record<UsageEventName, string> = {
  oferta_vista: "Oferta vista",
  quadra_criada: "Quadra criada",
  pix_gerado: "Pix gerado",
  mensalidade_paga: "Mensalidade paga",
  pagina_publicada: "Página publicada",
  reserva_pedida: "Reserva pedida",
  reserva_confirmada: "Reserva confirmada",
};

const ORIGINS: Record<UsageEventInput["origin"], string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  google: "Google",
  indicacao: "Indicação",
  direto: "Direto",
  outro: "Outro",
};

export interface FunnelRow {
  name: string;
  origin: string | null;
  total: number;
}

/** O horário de Brasília é UTC-3 o ano todo desde 2019. */
const OFFSET_MS = 3 * 3_600_000;
const DAY_MS = 24 * 3_600_000;

/** O dia em Brasília no instante `now`, "AAAA-MM-DD". */
export const brasiliaDay = (now: number) => new Date(now - OFFSET_MS).toISOString().slice(0, 10);

/** Consulta do dia, da meia-noite à meia-noite seguinte em Brasília. */
export function funnelQuery(day: string): string {
  const start = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(day) + OFFSET_MS : NaN;
  // A segunda conferência recusa dia que não existe, como 30 de fevereiro.
  if (Number.isNaN(start) || brasiliaDay(start) !== day) {
    throw new Error(`Data inválida: "${day}". Use AAAA-MM-DD.`);
  }
  return (
    "SELECT name, origin, COUNT(*) AS total FROM usage_events " +
    `WHERE created_at >= ${start} AND created_at < ${start + DAY_MS} GROUP BY name, origin`
  );
}

export function formatFunnel(rows: readonly FunnelRow[]): string {
  const table = (
    labels: Record<string, string>,
    matches: (row: FunnelRow, key: string) => boolean,
  ) =>
    Object.entries(labels).map(([key, label]) => {
      const total = rows.reduce((sum, row) => (matches(row, key) ? sum + row.total : sum), 0);
      return `  ${label.padEnd(20)}${String(total).padStart(6)}`;
    });
  return [
    ...table(EVENTS, (row, key) => row.name === key),
    "",
    "Origem das visitas (oferta vista)",
    ...table(ORIGINS, (row, key) => row.name === "oferta_vista" && row.origin === key),
  ].join("\n");
}

function main() {
  const { values, positionals } = parseArgs({
    options: { remote: { type: "boolean", default: false } },
    allowPositionals: true,
  });
  if (positionals.length > 1) throw new Error("Informe uma data só.");
  const day = positionals[0] ?? brasiliaDay(Date.now());
  const query = funnelQuery(day);
  const target = values.remote ? "--remote" : "--local";
  const { status, stdout, stderr } = spawnSync(
    "wrangler",
    ["d1", "execute", "DB", target, "--json", "--command", query],
    { cwd: join(import.meta.dirname, ".."), encoding: "utf8" },
  );
  if (status !== 0) {
    if (!values.remote && stdout.includes("no such table")) {
      throw new Error("O banco local ainda não existe. Rode `npm run dev:api` uma vez.");
    }
    throw new Error(`O Wrangler não conseguiu consultar o banco:\n${stdout}${stderr}`);
  }
  const [{ results }] = JSON.parse(stdout) as [{ results: FunnelRow[] }];
  const [year, month, date] = day.split("-");
  console.log(
    `\nFunil de ${date}/${month}/${year} (Brasília), banco ${values.remote ? "remoto" : "local"}\n`,
  );
  console.log(formatFunnel(results));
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
