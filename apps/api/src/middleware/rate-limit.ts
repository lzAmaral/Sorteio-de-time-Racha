import {
  createCourt,
  createManualBooking,
  createPurchase,
  createRecurringBooking,
  deleteRecurringBooking,
  requestBooking,
  sendEvent,
  updateCourt,
} from "@racha/contracts";
import type { Endpoint } from "@racha/contracts";
import type { Context, MiddlewareHandler } from "hono";
import type { AppEnv, RateLimitName } from "../env";
import { ApiError } from "../errors";

/*
 * Limite por aparelho, com o Rate Limiting da Cloudflare. Os números ficam no wrangler.jsonc
 * e o motivo de cada um em docs/operacao.md. A contagem é aproximada e separada por data
 * center: segura quem dispara em série, não quem usa muitas redes. Contra encher a agenda,
 * quem garante são os limites gravados no banco (`MAX_PENDING` e `MAX_PER_DAY`).
 */

/** Janela de todos os limites no wrangler.jsonc: em até um minuto, a contagem recomeça. */
const PERIOD_SECONDS = 60;

/** Rotas com limite próprio. As outras usam o de leitura ou o de escrita, pelo método. */
const OWN_LIMIT = new Map<Endpoint, RateLimitName>([
  // Gravam de dezenas a milhares de linhas de uma vez, e a cota do banco é de todas as quadras.
  [createCourt, "RATE_LIMIT_BULK"],
  [updateCourt, "RATE_LIMIT_BULK"],
  [createManualBooking, "RATE_LIMIT_BULK"],
  [createRecurringBooking, "RATE_LIMIT_BULK"],
  [deleteRecurringBooking, "RATE_LIMIT_BULK"],
  [requestBooking, "RATE_LIMIT_BOOKING"],
  [createPurchase, "RATE_LIMIT_PURCHASE"],
  [sendEvent, "RATE_LIMIT_EVENT"],
]);

/**
 * Qual limite vale para a rota. `null` só para outro sistema (webhook): barrar uma entrega
 * da AbacatePay atrasaria a liberação de quem pagou.
 */
export function limitOf(endpoint: Endpoint): RateLimitName | null {
  if (endpoint.access === "signed") return null;
  return (
    OWN_LIMIT.get(endpoint) ??
    (endpoint.method === "GET" ? "RATE_LIMIT_READ" : "RATE_LIMIT_WRITE")
  );
}

/** Vem antes de tudo na rota: quem passou do limite não chega ao banco. */
export function rateLimit(name: RateLimitName | null): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (name && !(await isWithinLimit(c, name))) {
      throw new ApiError("rate_limited", MESSAGES[name], PERIOD_SECONDS);
    }
    await next();
  };
}

/** Conta esta requisição e diz se o aparelho ainda está dentro do limite. */
export async function isWithinLimit(c: Context<AppEnv>, name: RateLimitName): Promise<boolean> {
  const ip = c.req.header("CF-Connecting-IP");
  return !ip || isAllowed(c.env[name], networkOf(ip));
}

const MESSAGES: Partial<Record<RateLimitName, string>> = {
  RATE_LIMIT_BOOKING:
    "Muitos pedidos em pouco tempo. Espere um minuto e tente de novo, ou fale com a quadra pelo WhatsApp.",
};

/**
 * Sem o recurso, ou com ele falhando, a requisição passa: o limite nunca pode ser o motivo de
 * a API parar. O erro vai para o log sem detalhe, porque a mensagem poderia trazer o IP.
 */
async function isAllowed(limiter: RateLimit | undefined, key: string): Promise<boolean> {
  try {
    return !limiter || (await limiter.limit({ key })).success;
  } catch {
    console.error("Limite por aparelho fora do ar: a requisição passou sem ele");
    return true;
  }
}

/**
 * IPv4 inteiro; IPv6 pelos primeiros 64 bits, que são da linha ou do celular. O aparelho
 * troca o resto sozinho, e contar o endereço inteiro daria um limite novo a cada troca.
 */
export function networkOf(ip: string): string {
  // IPv4 escrito como IPv6 (::ffff:203.0.113.7).
  if (ip.includes(".")) return ip.slice(ip.lastIndexOf(":") + 1);
  if (!ip.includes(":")) return ip;
  // `::` abrevia os zeros que faltam para oito grupos.
  const [start = [], end = []] = ip
    .toLowerCase()
    .split("::")
    .map((part) => (part ? part.split(":") : []));
  const zeros = Array<string>(Math.max(0, 8 - start.length - end.length)).fill("0");
  return [...start, ...zeros, ...end]
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":");
}
