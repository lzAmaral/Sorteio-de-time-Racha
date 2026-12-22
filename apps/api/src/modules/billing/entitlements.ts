import { paidPeriod } from "@racha/core";
import { newId, selectRows } from "@racha/db";
import type { Db } from "@racha/db";
import { entitlements, purchases, webhookEvents } from "@racha/db/billing";
import { and, eq, gte, inArray, lt, max, ne, not, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { recordEvent } from "../events";

/*
 * Único lugar que libera e retira período de uma compra. Cada tentativa é um `batch`, uma
 * transação no D1: período, estado da compra e evento processado mudam juntos ou não mudam.
 *
 * A conta do período é do core e não cabe no SQL. Por isso o prazo é lido antes, e a
 * gravação só vale se ele não mudou nesse meio-tempo; se mudou, calcula de novo.
 */

export type StoredPurchase = typeof purchases.$inferSelect;

/** Estados em que um pagamento ainda libera o período. `reembolsada` é definitivo. */
const PAYABLE: StoredPurchase["status"][] = ["pendente", "expirada", "cancelada"];

/** Cada tentativa perdida é outra compra da mesma quadra que entrou na frente. */
const MAX_ATTEMPTS = 5;

/**
 * Fim do último período pago da quadra, ou `null` se nunca houve um. A mensalidade está
 * em dia enquanto for maior que agora. Usada para publicar e para aceitar pedidos.
 */
export async function arenaPaidUntil(db: Db, arenaId: string): Promise<number | null> {
  const row = await lastEnd(db, arenaId).get();
  return row?.paidUntil ?? null;
}

interface Settlement {
  /** Cobrança paga ou reembolsada. */
  chargeId: string;
  /** Entrega de webhook a marcar como processada; `null` se veio de consulta. */
  eventId: string | null;
  now: number;
}

/**
 * Libera o período de uma compra paga. Devolve `true` só na chamada que liberou: repetida,
 * simultânea ou depois de reembolso, não muda nada e devolve `false`.
 */
export async function releasePeriod(
  db: Db,
  { id: purchaseId, arenaId, months }: StoredPurchase,
  { chargeId, eventId, now }: Settlement,
): Promise<boolean> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const paidUntil = await arenaPaidUntil(db, arenaId);
    const period = {
      id: newId(),
      arenaId,
      purchaseId,
      ...paidPeriod({ paidAt: now, paidUntil, months }),
      createdAt: now,
    };
    const payable = and(eq(purchases.id, purchaseId), inArray(purchases.status, PAYABLE));
    const [released, , , [current]] = await db.batch([
      db
        .insert(entitlements)
        .select(
          selectRows(
            entitlements,
            [period],
            sql`(${lastEnd(db, arenaId)}) is ${paidUntil}
              and exists (select 1 from ${purchases} where ${payable})`,
          ),
        )
        .returning({ id: entitlements.id }),
      db
        .update(purchases)
        .set({
          status: "paga",
          paidAt: now,
          chargeId: sql`coalesce(${purchases.chargeId}, ${chargeId})`,
          updatedAt: now,
        })
        .where(and(payable, hasPeriod(purchaseId))),
      finishEvent(db, eventId, purchaseId, ["paga", "reembolsada"], now),
      db.select({ status: purchases.status }).from(purchases).where(eq(purchases.id, purchaseId)),
    ]);
    if (released.length > 0) {
      await recordEvent(db, { name: "mensalidade_paga", arenaId }, now);
      return true;
    }
    if (!current || !PAYABLE.includes(current.status)) return false;
  }
  throw new Error("Período não liberado: o prazo da quadra mudou em todas as tentativas");
}

/**
 * Pagamento devolvido (reembolso ou disputa perdida): a compra vira `reembolsada` e o que
 * resta do período dela é retirado. Período comprado depois é adiantado, para a quadra não
 * ficar com o tempo devolvido nem perder o que continua pago.
 */
export async function revokePeriod(
  db: Db,
  { id: purchaseId, arenaId }: StoredPurchase,
  { eventId, now }: Settlement,
): Promise<void> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const period = await db
      .select()
      .from(entitlements)
      .where(eq(entitlements.purchaseId, purchaseId))
      .get();
    const { id, startsAt, endsAt } = period ?? { id: "", startsAt: 0, endsAt: 0 };
    const unused = Math.max(0, endsAt - Math.max(startsAt, now));
    const same = and(
      eq(entitlements.id, id),
      eq(entitlements.startsAt, startsAt),
      eq(entitlements.endsAt, endsAt),
    );
    const [, , , , , [current]] = await db.batch([
      // Adianta em dois passos, com o início negativo no meio: o SQLite confere a chave única
      // (quadra, início) a cada linha, e o lugar novo de um período pode ser o antigo de outro.
      db
        .update(entitlements)
        .set({
          startsAt: sql`${unused} - ${entitlements.startsAt}`,
          endsAt: sql`${entitlements.endsAt} - ${unused}`,
        })
        .where(
          and(
            eq(entitlements.arenaId, arenaId),
            gte(entitlements.startsAt, endsAt),
            sql`${id} in (select ${entitlements.id} from ${entitlements} where ${same})`,
          ),
        ),
      db.delete(entitlements).where(same),
      db
        .update(entitlements)
        .set({ startsAt: sql`-${entitlements.startsAt}` })
        .where(and(eq(entitlements.arenaId, arenaId), lt(entitlements.startsAt, 0))),
      db
        .update(purchases)
        .set({ status: "reembolsada", updatedAt: now })
        .where(
          and(
            eq(purchases.id, purchaseId),
            ne(purchases.status, "reembolsada"),
            not(hasPeriod(purchaseId)),
          ),
        ),
      finishEvent(db, eventId, purchaseId, ["reembolsada"], now),
      db.select({ status: purchases.status }).from(purchases).where(eq(purchases.id, purchaseId)),
    ]);
    if (current?.status === "reembolsada") return;
  }
  throw new Error("Período não retirado: o prazo da quadra mudou em todas as tentativas");
}

// --- Peças do SQL ---

const lastEnd = (db: Db, arenaId: string) =>
  db
    .select({ paidUntil: max(entitlements.endsAt) })
    .from(entitlements)
    .where(eq(entitlements.arenaId, arenaId));

const hasPeriod = (purchaseId: string): SQL =>
  sql`exists (select 1 from ${entitlements} where ${entitlements.purchaseId} = ${purchaseId})`;

/**
 * Só marca como processado se a compra chegou, nesta transação ou antes, a um estado que
 * resolve o evento. "Paga" não resolve um reembolso: o período ainda precisa sair.
 */
const finishEvent = (
  db: Db,
  eventId: string | null,
  purchaseId: string,
  settled: StoredPurchase["status"][],
  now: number,
) =>
  db
    .update(webhookEvents)
    .set({ processedAt: now })
    .where(
      sql`${webhookEvents.id} = ${eventId} and ${webhookEvents.processedAt} is null
        and exists (select 1 from ${purchases} where ${purchases.id} = ${purchaseId}
          and ${inArray(purchases.status, settled)})`,
    );
