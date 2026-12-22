import { createHmac } from "node:crypto";
import type { Bindings } from "../../src/env";

/** Valores de mentira, no formato dos reais. */
export const SECRETS = {
  ABACATEPAY_API_KEY: "abc_dev_chave-de-teste",
  ABACATEPAY_WEBHOOK_SECRET: "segredo-do-webhook-de-teste-0123456789",
  ABACATEPAY_WEBHOOK_HMAC_KEY: "chave-publica-de-assinatura-de-teste",
} satisfies Partial<Bindings>;

interface FakeCharge {
  id: string;
  externalId: string;
  amount: number;
  status: string;
  brCode: string;
  expiresAt: string;
}

/**
 * AbacatePay simulada, com o comportamento documentado do Pix transparente: criar de novo
 * com o mesmo `externalId` devolve a cobrança pendente, e `check` só traz id, status e prazo.
 */
export function fakeAbacatePay() {
  const charges: FakeCharge[] = [];
  const calls: { operation: string; body: any; headers: Headers }[] = [];
  /** Roda depois de processar a chamada e antes de responder: pode lançar ou trocar a resposta. */
  let interfere: ((operation: string) => unknown) | undefined;

  const respond = (data: unknown) => Response.json({ data, success: true, error: null });
  const refuse = (status: number, error: string) =>
    Response.json({ data: null, success: false, error }, { status });

  async function fetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
    const url = new URL(String(input));
    if (url.origin + url.pathname.slice(0, 3) !== "https://api.abacatepay.com/v2") {
      throw new Error(`Chamada externa inesperada: ${url}`);
    }
    const operation = url.pathname.slice("/v2/transparents/".length);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ operation, body, headers: new Headers(init?.headers) });
    const response = handle(operation, url, body);
    const override = await interfere?.(operation);
    return override instanceof Response ? override : response;
  }

  function handle(operation: string, url: URL, body: any): Response {
    if (operation === "create") {
      const { externalId, amount, expiresIn } = body.data;
      let charge = charges.find((c) => c.externalId === externalId && c.status === "PENDING");
      if (!charge) {
        const id = `pix_char_${charges.length + 1}_${externalId}`;
        const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();
        charge = { id, externalId, amount, status: "PENDING", brCode: `000201-${id}`, expiresAt };
        charges.push(charge);
      }
      return respond({ ...charge, brCodeBase64: "data:image/png;base64,AAAA", devMode: true });
    }
    if (operation === "check") {
      const charge = charges.find(({ id }) => id === url.searchParams.get("id"));
      if (!charge) return refuse(400, "Pix QR Code not found");
      return respond({ id: charge.id, status: charge.status, expiresAt: charge.expiresAt });
    }
    return refuse(401, "Invalid API call");
  }

  return {
    fetch,
    charges,
    calls,
    count: (operation: string) => calls.filter((c) => c.operation === operation).length,
    chargeOf(purchaseId: string) {
      const charge = charges.find(({ externalId }) => externalId === purchaseId);
      if (!charge) throw new Error("Cobrança não criada");
      return charge;
    },
    /** Interfere nas próximas chamadas, até ser chamado sem argumento. */
    interfere(hook?: (operation: string) => unknown) {
      interfere = hook;
    },
    refuse,
  };
}

/** Dados de quem pagou, que vêm no evento e não podem aparecer em lugar nenhum. */
export const PAYER = { name: "Maria Pagadora", taxId: "529.***.247-**" };

/** Entrega no formato da documentação, com campos que ignoramos. */
export function delivery(
  charge: { id: string; externalId?: string | null; amount: number },
  {
    id = `log_${crypto.randomUUID()}`,
    event = "transparent.completed",
    status = "PAID",
    devMode = true,
  } = {},
) {
  return {
    id,
    event,
    apiVersion: 2,
    devMode,
    data: {
      transparent: {
        id: charge.id,
        externalId: charge.externalId ?? null,
        amount: charge.amount,
        customerFee: null,
        paidAmount: null,
        platformFee: 80,
        status,
        items: [],
        frequency: "ONE_TIME",
        devMode,
        metadata: {},
      },
      customer: { id: "", name: null, email: null, taxId: null },
      payerInformation: { method: "PIX", PIX: { ...PAYER, isSameAsCustomer: false } },
    },
  };
}

/** Assinada como a AbacatePay assina: HMAC-SHA256 do corpo, em base64. */
export function signed(body: string, overrides: Record<string, string> = {}): RequestInit {
  return {
    method: "POST",
    body,
    headers: {
      "Content-Type": "application/json",
      "X-Webhook-Secret": SECRETS.ABACATEPAY_WEBHOOK_SECRET,
      "X-Webhook-Signature": createHmac("sha256", SECRETS.ABACATEPAY_WEBHOOK_HMAC_KEY)
        .update(body)
        .digest("base64"),
      ...overrides,
    },
  };
}
