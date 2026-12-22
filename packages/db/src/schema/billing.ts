import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { arenas } from "./arenas";
import { createdAt, id, updatedAt } from "./columns";

export const PURCHASE_STATUSES = [
  "pendente",
  "paga",
  "expirada",
  "cancelada",
  "reembolsada",
] as const;

/** Compra de mensalidade. O `id` vai para a AbacatePay como `externalId`. */
export const purchases = sqliteTable(
  "purchases",
  {
    id: id(),
    arenaId: text("arena_id")
      .notNull()
      .references(() => arenas.id),
    requestId: text("request_id").notNull(),
    plan: text("plan").notNull(),
    /** Copiados do plano na hora da compra: mudar o preço não muda compra antiga. */
    months: integer("months").notNull(),
    amountCents: integer("amount_cents").notNull(),
    status: text("status", { enum: PURCHASE_STATUSES }).notNull(),
    /** ID da cobrança na AbacatePay. Nulo até ela responder. */
    chargeId: text("charge_id").unique(),
    pixCode: text("pix_code"),
    expiresAt: integer("expires_at"),
    paidAt: integer("paid_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("purchases_arena_request_idx").on(table.arenaId, table.requestId),
    index("purchases_status_idx").on(table.status, table.createdAt),
    check("purchases_positive", sql`${table.months} > 0 and ${table.amountCents} > 0`),
  ],
);

/** Período pago. A página aceita reservas enquanto houver um período em vigor. */
export const entitlements = sqliteTable(
  "entitlements",
  {
    id: id(),
    arenaId: text("arena_id")
      .notNull()
      .references(() => arenas.id),
    /**
     * Uma compra libera no máximo um período, mesmo com webhook repetido. Nulo quando
     * o acesso é liberado à mão (venda por link de pagamento).
     */
    purchaseId: text("purchase_id")
      .unique()
      .references(() => purchases.id),
    startsAt: integer("starts_at").notNull(),
    endsAt: integer("ends_at").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    // Duas compras pagas ao mesmo tempo não podem calcular o mesmo início e perder prazo.
    uniqueIndex("entitlements_arena_starts_idx").on(table.arenaId, table.startsAt),
    index("entitlements_arena_ends_idx").on(table.arenaId, table.endsAt),
    check("entitlements_interval", sql`${table.endsAt} > ${table.startsAt}`),
  ],
);

/**
 * Entregas de webhook já recebidas. O corpo não é guardado porque traz dado pessoal
 * de quem pagou; para investigar, consulte a cobrança na AbacatePay.
 */
export const webhookEvents = sqliteTable("webhook_events", {
  /** ID da entrega na AbacatePay: não muda quando ela tenta de novo. */
  id: text("id").primaryKey(),
  event: text("event").notNull(),
  chargeId: text("charge_id"),
  receivedAt: integer("received_at").notNull(),
  /** Nulo enquanto não foi processado: repetição de entrega tenta outra vez. */
  processedAt: integer("processed_at"),
});
