import * as z from "zod";
import type { Bindings } from "../../env";
import { ApiError } from "../../errors";

/*
 * Tudo que depende da AbacatePay (API v2, docs.abacatepay.com). Para o log vão só a
 * operação, o status e a mensagem de erro dela: nunca a chave, o corpo ou o código Pix.
 */

const API_URL = "https://api.abacatepay.com/v2";
const TIMEOUT_MS = 10_000;

/** Validade do Pix. Quem perde o prazo gera outro. */
export const CHARGE_TTL_MS = 60 * 60_000;

export interface AbacatePay {
  apiKey: string;
  webhookSecret: string;
  webhookHmacKey: string;
  /** A chave define o ambiente: `abc_dev_` é Modo Teste, sem dinheiro de verdade. */
  devMode: boolean;
}

/** `null` se faltar alguma variável: vender sem poder confirmar o pagamento seria pior. */
export function abacatePay(env: Bindings): AbacatePay | null {
  const apiKey = env.ABACATEPAY_API_KEY;
  const webhookSecret = env.ABACATEPAY_WEBHOOK_SECRET;
  const webhookHmacKey = env.ABACATEPAY_WEBHOOK_HMAC_KEY;
  if (!apiKey || !webhookSecret || !webhookHmacKey) return null;
  return { apiKey, webhookSecret, webhookHmacKey, devMode: apiKey.startsWith("abc_dev_") };
}

const charge = z.object({
  id: z.string().min(1),
  amount: z.int(),
  brCode: z.string().min(1),
  expiresAt: z.iso.datetime({ offset: true }).transform((iso) => Date.parse(iso)),
});

export type Charge = z.output<typeof charge>;

/**
 * Cria a cobrança Pix da compra. Repetir é seguro: enquanto a cobrança está pendente, a
 * AbacatePay devolve a mesma para o mesmo `externalId`, em vez de criar outra.
 */
export async function createCharge(
  config: AbacatePay,
  { id, plan, amountCents }: { id: string; plan: string; amountCents: number },
): Promise<Charge> {
  const created = await call(config, "criar cobrança", charge, "/transparents/create", {
    method: "POST",
    body: JSON.stringify({
      method: "PIX",
      data: {
        amount: amountCents,
        expiresIn: CHARGE_TTL_MS / 1000,
        externalId: id,
        // Sem acento: ela recusa alguns caracteres, e a lista não é documentada.
        description: `VaiTerRacha plano ${plan}`,
      },
    }),
  });
  if (created.amount !== amountCents) throw failure("criar cobrança", "valor diferente");
  return created;
}

/**
 * Situação da cobrança: `PENDING`, `PAID`, `EXPIRED`… A rota não devolve o valor, que foi
 * conferido na criação e é fixo no código Pix.
 */
export async function chargeStatus(config: AbacatePay, chargeId: string): Promise<string> {
  const path = `/transparents/check?id=${encodeURIComponent(chargeId)}`;
  const schema = z.object({ id: z.literal(chargeId), status: z.string() });
  return (await call(config, "consultar cobrança", schema, path)).status;
}

async function call<T>(
  { apiKey }: AbacatePay,
  operation: string,
  schema: z.ZodType<T>,
  path: string,
  init?: RequestInit,
): Promise<T> {
  let status: number;
  let body: unknown;
  try {
    const response = await fetch(API_URL + path, {
      ...init,
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    status = response.status;
    body = await response.json();
  } catch (error) {
    // Rede, tempo limite ou resposta que não é JSON. Só o nome: a mensagem cita o conteúdo.
    throw failure(operation, (error as Error).name);
  }
  const ok = z.object({ success: z.literal(true), data: schema }).safeParse(body);
  if (ok.success) return ok.data.data;
  const refused = z.object({ error: z.string() }).safeParse(body);
  const reason = refused.success ? refused.data.error.slice(0, 200) : "resposta inesperada";
  throw failure(operation, `${status} ${reason}`);
}

function failure(operation: string, reason: string): ApiError {
  console.error(`AbacatePay, ${operation}: ${reason}`);
  return new ApiError("payment_provider_error");
}

/**
 * A entrega veio mesmo da AbacatePay? O segredo prova a origem; a assinatura, que usa uma
 * chave pública dela, prova que o corpo não mudou. As duas são conferidas, em tempo
 * constante e sobre o corpo bruto.
 */
export async function isAuthentic(
  { webhookSecret, webhookHmacKey }: AbacatePay,
  request: Request,
  rawBody: ArrayBuffer,
): Promise<boolean> {
  const secret =
    request.headers.get("X-Webhook-Secret") ??
    new URL(request.url).searchParams.get("webhookSecret") ??
    "";
  const signature = decodeBase64(request.headers.get("X-Webhook-Signature") ?? "");

  // `verify` compara em tempo constante. Assinar o recebido e verificar contra o esperado
  // usa isso para comparar o segredo, sem revelar nem o tamanho dele.
  const secretKey = await hmacKey(webhookSecret);
  const received = await crypto.subtle.sign("HMAC", secretKey, encode(secret));
  const sameSecret = await crypto.subtle.verify(
    "HMAC",
    secretKey,
    received,
    encode(webhookSecret),
  );
  const intact = await crypto.subtle.verify(
    "HMAC",
    await hmacKey(webhookHmacKey),
    signature,
    rawBody,
  );
  return sameSecret && intact;
}

const encode = (text: string) => new TextEncoder().encode(text);

const hmacKey = (key: string) =>
  crypto.subtle.importKey("raw", encode(key), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);

/** Texto que não é base64 vira assinatura vazia, que nunca confere. */
function decodeBase64(text: string): Uint8Array<ArrayBuffer> {
  try {
    return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
  } catch {
    return new Uint8Array();
  }
}
