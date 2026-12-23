import { BILLING_PLANS } from "@racha/contracts";
import type { BillingPlan, Purchase, PurchaseInput } from "@racha/contracts";
import { newId, selectRows } from "@racha/db";
import type { Db } from "@racha/db";
import { entitlements, purchases, webhookEvents } from "@racha/db/billing";
import {
  and,
  asc,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  min,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import { ApiError, logFailure } from "../../errors";
import { recordEvent } from "../events";
import { CHARGE_TTL_MS, chargeStatus, createCharge } from "./abacatepay";
import type { AbacatePay } from "./abacatepay";
import { arenaPaidUntil, releasePeriod, revokePeriod } from "./entitlements";
import type { StoredPurchase } from "./entitlements";

/** Códigos Pix que uma quadra pode ter esperando pagamento. Pago ou vencido abre vaga. */
export const MAX_PENDING_PURCHASES = 5;

/**
 * Tempo em que uma compra ainda sem cobrança conta no limite: cobre a chamada em andamento.
 * Depois disso a AbacatePay falhou, e a falha dela não pode impedir o dono de tentar de novo.
 */
const CREATING_MS = 60_000;

/** Freio: no máximo uma consulta à AbacatePay por compra neste intervalo. */
const CHECK_INTERVAL_MS = 15_000;

/** A recuperação automática olha compras deste período para cá. */
const RECOVERY_WINDOW_MS = 3 * 24 * 60 * 60_000;

/**
 * Compras por execução do cron. O plano grátis dá 50 consultas ao banco e 50 chamadas
 * externas por execução; cada compra usa cerca de 3 e 1.
 */
const RECOVERY_BATCH = 10;

/** Estados que a consulta à AbacatePay ainda pode mudar. */
const OPEN: StoredPurchase["status"][] = ["pendente", "expirada"];

/**
 * Compra paga também é conferida, uma vez por dia, pelo reembolso cujo webhook não chegou. O
 * arrependimento vale por 7 dias, e o resto é folga para acordo e disputa.
 */
const REFUND_WINDOW_MS = 30 * 24 * 60 * 60_000;
const REFUND_CHECK_MS = 24 * 60 * 60_000;
const REFUND_BATCH = 5;

/**
 * Compra um período. A compra é gravada antes da cobrança: se algo cair no meio, repetir
 * com a mesma `requestId` retoma do ponto em que parou, sem duplicar compra nem cobrança.
 *
 * O limite é conferido na própria gravação: compras simultâneas não passam juntas pela
 * última vaga.
 */
export async function buy(
  db: Db,
  config: AbacatePay,
  { arenaId, requestId, plan }: PurchaseInput,
  now: number,
): Promise<string> {
  const { months, amountCents } = BILLING_PLANS[plan];
  const row: StoredPurchase = {
    id: newId(),
    arenaId,
    requestId,
    plan,
    months,
    amountCents,
    status: "pendente",
    chargeId: null,
    pixCode: null,
    expiresAt: now + CHARGE_TTL_MS,
    paidAt: null,
    createdAt: now,
    updatedAt: now,
  };
  const pending = and(
    eq(purchases.arenaId, arenaId),
    eq(purchases.status, "pendente"),
    gt(purchases.expiresAt, now),
    or(isNotNull(purchases.chargeId), gt(purchases.createdAt, now - CREATING_MS)),
  );
  const [, [purchase]] = await db.batch([
    db
      .insert(purchases)
      .select(
        selectRows(
          purchases,
          [row],
          sql`(select count(*) from ${purchases} where ${pending}) < ${MAX_PENDING_PURCHASES}`,
        ),
      )
      .onConflictDoNothing({ target: [purchases.arenaId, purchases.requestId] }),
    db
      .select()
      .from(purchases)
      .where(and(eq(purchases.arenaId, arenaId), eq(purchases.requestId, requestId))),
  ]);
  if (!purchase) {
    const next = await db
      .select({ at: min(purchases.expiresAt) })
      .from(purchases)
      .where(pending)
      .get();
    const seconds = Math.max(1, Math.ceil(((next?.at ?? now) - now) / 1000));
    throw new ApiError(
      "too_many_pending",
      `Já há códigos Pix demais esperando pagamento. Pague um deles ou tente de novo em ${Math.ceil(seconds / 60)} min.`,
      seconds,
    );
  }
  if (purchase.plan !== plan) throw new ApiError("request_id_reused");

  if (purchase.status === "pendente" && !purchase.chargeId) {
    const charge = await createCharge(config, purchase);
    // Só a primeira cobrança vale. O código de outra nunca chega a ser mostrado.
    const saved = await db
      .update(purchases)
      .set({
        chargeId: charge.id,
        pixCode: charge.brCode,
        expiresAt: charge.expiresAt,
        updatedAt: now,
      })
      .where(and(eq(purchases.id, purchase.id), isNull(purchases.chargeId)))
      .returning({ id: purchases.id });
    if (saved.length > 0) await recordEvent(db, { name: "pix_gerado", arenaId }, now);
  }
  return purchase.id;
}

/** A compra como a tela vê. O código Pix só aparece enquanto dá para pagar. */
export async function viewPurchase(db: Db, id: string): Promise<Purchase> {
  const row = await db.select().from(purchases).where(eq(purchases.id, id)).get();
  if (!row) throw new ApiError("not_found");
  const { arenaId, amountCents, status, pixCode, expiresAt, paidAt } = row;
  return {
    id,
    arenaId,
    plan: row.plan as BillingPlan,
    amountCents,
    status,
    pixCode: status === "pendente" ? pixCode : null,
    expiresAt,
    paidAt,
    paidUntil: await arenaPaidUntil(db, arenaId),
  };
}

/**
 * Consulta a AbacatePay e aplica o que mudou, para o pagamento cujo webhook não chegou. O
 * `updatedAt` é o freio: quem chega dentro do intervalo não faz nada. Se a AbacatePay não
 * responder, a compra fica como está. Vencida continua podendo ser liberada.
 */
export async function refreshPurchase(
  db: Db,
  config: AbacatePay | null,
  id: string,
  now: number,
): Promise<void> {
  const [purchase] = await db
    .update(purchases)
    .set({ updatedAt: now })
    .where(
      and(
        eq(purchases.id, id),
        inArray(purchases.status, OPEN),
        lte(purchases.updatedAt, now - CHECK_INTERVAL_MS),
      ),
    )
    .returning();
  if (!purchase) return;

  const { chargeId, expiresAt } = purchase;
  const status = config && chargeId ? await statusOrNull(config, chargeId) : null;
  if (chargeId && status === "PAID") {
    await releasePeriod(db, purchase, { chargeId, eventId: null, now });
  } else if (chargeId && status === "REFUNDED") {
    await revokePeriod(db, purchase, { chargeId, eventId: null, now });
  } else if (status === "CANCELLED" || status === "FAILED") {
    await close(db, id, "cancelada", now);
  } else if (status === "EXPIRED" || (expiresAt !== null && expiresAt <= now)) {
    await close(db, id, "expirada", now);
  }
}

/** A falha já foi para o log, e a tela continua mostrando o que está gravado. */
async function statusOrNull(config: AbacatePay, chargeId: string): Promise<string | null> {
  try {
    return await chargeStatus(config, chargeId);
  } catch (error) {
    if (error instanceof ApiError) return null;
    throw error;
  }
}

const close = (db: Db, id: string, status: "cancelada" | "expirada", now: number) =>
  db
    .update(purchases)
    .set({ status, updatedAt: now })
    .where(and(eq(purchases.id, id), eq(purchases.status, "pendente")));

/**
 * Rede de segurança do cron: confere as compras recentes em aberto, começando pela que está
 * há mais tempo sem consulta. Assim o pagamento é liberado, e o reembolso percebido, mesmo com
 * a tela fechada e o webhook perdido. A falha de uma compra não impede as outras.
 */
export async function recoverPayments(
  db: Db,
  config: AbacatePay | null,
  now: number,
): Promise<void> {
  if (!config) return;
  const open = await db
    .select({ id: purchases.id })
    .from(purchases)
    .where(
      and(
        inArray(purchases.status, OPEN),
        isNotNull(purchases.chargeId),
        gt(purchases.createdAt, now - RECOVERY_WINDOW_MS),
      ),
    )
    .orderBy(asc(purchases.updatedAt))
    .limit(RECOVERY_BATCH);
  const paid = await db
    .select({ id: purchases.id })
    .from(purchases)
    .where(refundDue(now))
    .orderBy(asc(purchases.updatedAt))
    .limit(REFUND_BATCH);
  const checks = [
    ...open.map(({ id }) => () => refreshPurchase(db, config, id, now)),
    ...paid.map(({ id }) => () => checkRefund(db, config, id, now)),
  ];
  for (const check of checks) {
    try {
      await check();
    } catch (error) {
      logFailure(error);
    }
  }
}

const refundDue = (now: number) =>
  and(
    eq(purchases.status, "paga"),
    isNotNull(purchases.chargeId),
    gt(purchases.paidAt, now - REFUND_WINDOW_MS),
    lte(purchases.updatedAt, now - REFUND_CHECK_MS),
  );

/** Retira o período se a AbacatePay já devolveu o dinheiro. O `updatedAt` é o freio, como acima. */
async function checkRefund(db: Db, config: AbacatePay, id: string, now: number): Promise<void> {
  const [purchase] = await db
    .update(purchases)
    .set({ updatedAt: now })
    .where(and(eq(purchases.id, id), refundDue(now)))
    .returning();
  if (!purchase?.chargeId) return;
  const { chargeId } = purchase;
  if ((await statusOrNull(config, chargeId)) === "REFUNDED") {
    await revokePeriod(db, purchase, { chargeId, eventId: null, now });
  }
}

/** Tempo para uma entrega que falhou se resolver sozinha, na repetição da AbacatePay. */
const WEBHOOK_GRACE_MS = 10 * 60_000;

/**
 * Há pagamento parado, que pede alguém olhando? Vale para entrega de webhook recebida e não
 * processada e para compra paga sem período. Só responde sim ou não: a rota é pública. O que
 * fazer está em docs/operacao.md.
 */
export async function hasStuckPayment(db: Db, now: number): Promise<boolean> {
  const unprocessed = db
    .select({ id: webhookEvents.id })
    .from(webhookEvents)
    .where(
      and(
        isNull(webhookEvents.processedAt),
        lte(webhookEvents.receivedAt, now - WEBHOOK_GRACE_MS),
      ),
    );
  const withoutPeriod = db
    .select({ id: purchases.id })
    .from(purchases)
    .where(
      and(
        eq(purchases.status, "paga"),
        notExists(
          db
            .select({ id: entitlements.id })
            .from(entitlements)
            .where(eq(entitlements.purchaseId, purchases.id)),
        ),
      ),
    );
  const { stuck } = await db.get<{ stuck: number }>(
    sql`select ${or(exists(unprocessed), exists(withoutPeriod))} as stuck`,
  );
  return stuck === 1;
}
