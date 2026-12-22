import { createPurchase, getPurchase, receiveWebhook } from "@racha/contracts";
import { createDb } from "@racha/db";
import type { Bindings } from "../../env";
import { ApiError } from "../../errors";
import { route } from "../../route";
import { abacatePay } from "./abacatepay";
import { buy, recoverPayments, refreshPurchase, viewPurchase } from "./purchases";
import { receiveDelivery } from "./webhook";

export { arenaPaidUntil } from "./entitlements";
export { purchaseArenaId } from "./ownership";
export { hasStuckPayment } from "./purchases";

/** Sem as variáveis da AbacatePay, só a compra e o webhook respondem erro (502). */
function requireAbacatePay(env: Bindings) {
  const config = abacatePay(env);
  if (config) return config;
  throw new ApiError(
    "payment_provider_error",
    "O pagamento pelo site ainda não está disponível. Fale com a gente para assinar.",
  );
}

export const billingRoutes = [
  route(createPurchase, async ({ body, db, now }, c) => {
    const id = await buy(db, requireAbacatePay(c.env), body, now);
    return viewPurchase(db, id);
  }),
  route(getPurchase, async ({ params, db, now }, c) => {
    await refreshPurchase(db, abacatePay(c.env), params.id, now);
    return viewPurchase(db, params.id);
  }),
  route(receiveWebhook, async ({ db, now }, c) => {
    await receiveDelivery(db, requireAbacatePay(c.env), c.req.raw, now);
    return { received: true as const };
  }),
];

/** Cron: libera pagamentos cujo webhook não chegou, mesmo com a tela do dono fechada. */
export const recoverPendingPayments = (env: Bindings) =>
  recoverPayments(createDb(env.DB), abacatePay(env), Date.now());
