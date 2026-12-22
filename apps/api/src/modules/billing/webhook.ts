import { webhookBody } from "@racha/contracts";
import type { WebhookBody } from "@racha/contracts";
import type { Db } from "@racha/db";
import { purchases, webhookEvents } from "@racha/db/billing";
import { eq, or } from "drizzle-orm";
import { ApiError } from "../../errors";
import { isAuthentic } from "./abacatepay";
import type { AbacatePay } from "./abacatepay";
import { releasePeriod, revokePeriod } from "./entitlements";
import type { StoredPurchase } from "./entitlements";

type Transparent = NonNullable<WebhookBody["data"]["transparent"]>;

/**
 * Recebe uma entrega da AbacatePay. O status da resposta decide o que ela faz: `2xx`
 * encerra, `5xx` tenta de novo (até 7 vezes em 18 horas) e `4xx` desiste e mostra a falha
 * no painel dela. Por isso só responde `4xx` ao que repetir não resolve.
 *
 * O evento é registrado antes e marcado como processado na mesma transação que libera ou
 * retira o período. Sem `processed_at`, é uma entrega que falhou e pede atenção.
 */
export async function receiveDelivery(
  db: Db,
  config: AbacatePay,
  request: Request,
  now: number,
): Promise<void> {
  const rawBody = await request.arrayBuffer();
  if (!(await isAuthentic(config, request, rawBody))) {
    throw new ApiError("unauthenticated", "Assinatura inválida.");
  }
  const { id: eventId, event, devMode, data } = parseBody(rawBody);
  if (devMode !== config.devMode) {
    throw new ApiError("invalid_input", "Evento de outro ambiente.");
  }

  const charge = data.transparent;
  const outcome = charge && outcomeOf(event, charge.status);
  if (!charge || !outcome) return;

  const candidates = await findPurchases(db, charge);
  const [purchase] = candidates;
  if (!purchase) {
    // A conta da AbacatePay pode receber cobranças de outro produto. A nossa compra é
    // sempre gravada antes da cobrança, então esta não é nossa.
    console.warn(`Webhook ${eventId}: cobrança sem compra correspondente`);
    return;
  }

  await db
    .insert(webhookEvents)
    .values({ id: eventId, event, chargeId: charge.id, receivedAt: now })
    .onConflictDoNothing();
  if (candidates.length > 1 || !matches(purchase, charge)) {
    console.error(`Webhook ${eventId}: cobrança ou valor diferente da compra ${purchase.id}`);
    throw new ApiError("invalid_input", "Cobrança diferente da compra.");
  }

  const settlement = { chargeId: charge.id, eventId, now };
  if (outcome === "paga") await releasePeriod(db, purchase, settlement);
  else await revokePeriod(db, purchase, settlement);
}

/**
 * O que a entrega decide. Vale o `status` da cobrança, e não o nome do evento, porque eles
 * chegam fora de ordem: `transparent.disputed`, por exemplo, sai quando a disputa abre
 * (`UNDER_DISPUTE`), é ganha (`PAID`) ou é perdida (`REFUNDED`). Disputa aberta não muda
 * nada: o acesso segue até ela terminar. `null` é evento que não usamos.
 */
function outcomeOf(event: string, status: string): "paga" | "devolvida" | null {
  switch (event) {
    // O `status` de `lost` não está documentado, mas o dinheiro já foi devolvido.
    case "transparent.refunded":
    case "transparent.lost":
      return "devolvida";
    case "transparent.completed":
    case "transparent.disputed":
      if (status === "PAID") return "paga";
      return status === "REFUNDED" ? "devolvida" : null;
    default:
      return null;
  }
}

/** A mensagem do `JSON.parse` cita o corpo, que tem dado pessoal: não pode ir para o log. */
function parseBody(rawBody: ArrayBuffer): WebhookBody {
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(rawBody));
  } catch {
    json = undefined;
  }
  const result = webhookBody.safeParse(json);
  if (!result.success) throw new ApiError("invalid_input", "Evento fora do formato esperado.");
  return result.data;
}

/** Pela cobrança gravada ou, se ela se perdeu entre criar e gravar, pelo ID da compra. */
const findPurchases = (db: Db, { id, externalId }: Transparent): Promise<StoredPurchase[]> =>
  db
    .select()
    .from(purchases)
    .where(or(eq(purchases.chargeId, id), eq(purchases.id, externalId ?? "")));

const matches = (purchase: StoredPurchase, { id, externalId, amount }: Transparent) =>
  amount === purchase.amountCents &&
  (purchase.chargeId === null || purchase.chargeId === id) &&
  (externalId == null || externalId === purchase.id);
