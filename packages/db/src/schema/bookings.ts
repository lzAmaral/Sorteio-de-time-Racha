import { BLOCK_MINUTES, BOOKING_STATUSES } from "@racha/core";
import type { Weekday } from "@racha/core";
import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { arenas, courts } from "./arenas";
import { createdAt, id, updatedAt } from "./columns";

/** De onde veio a reserva: página pública, digitada pelo dono ou horário fixo. */
export const BOOKING_ORIGINS = ["online", "manual", "fixo"] as const;

/** Horário fixo ("toda quarta, 19h"). Cada data vira uma linha em `bookings`. */
export const recurringBookings = sqliteTable(
  "recurring_bookings",
  {
    id: id(),
    arenaId: text("arena_id")
      .notNull()
      .references(() => arenas.id),
    courtId: text("court_id").notNull(),
    requestId: text("request_id").notNull(),
    weekday: integer("weekday").$type<Weekday>().notNull(),
    /** Horário local, "HH:MM". */
    time: text("time").notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    /** Primeira e última data do período, "AAAA-MM-DD". */
    from: text("from_date").notNull(),
    until: text("until_date").notNull(),
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone"),
    note: text("note"),
    cancelledAt: integer("cancelled_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("recurring_bookings_arena_request_idx").on(table.arenaId, table.requestId),
    index("recurring_bookings_court_idx").on(table.arenaId, table.courtId),
    foreignKey({
      columns: [table.arenaId, table.courtId],
      foreignColumns: [courts.arenaId, courts.id],
    }),
  ],
);

export const bookings = sqliteTable(
  "bookings",
  {
    id: id(),
    arenaId: text("arena_id")
      .notNull()
      .references(() => arenas.id),
    courtId: text("court_id").notNull(),
    /** Nulo nas datas de um horário fixo: a idempotência fica em `recurring_bookings`. */
    requestId: text("request_id"),
    /** Link de quem reservou: /reserva/:token. */
    token: text("token").notNull().unique(),
    /** Identificador no Pix da quadra: até 25 letras ou números. */
    txid: text("txid").notNull().unique(),
    status: text("status", { enum: BOOKING_STATUSES }).notNull(),
    origin: text("origin", { enum: BOOKING_ORIGINS }).notNull(),
    recurringBookingId: text("recurring_booking_id").references(
      () => recurringBookings.id,
    ),
    startsAt: integer("starts_at").notNull(),
    endsAt: integer("ends_at").notNull(),
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone"),
    note: text("note"),
    priceCents: integer("price_cents").notNull(),
    /** Prazo do pedido. Nulo para reserva que não vence. */
    expiresAt: integer("expires_at"),
    paidAt: integer("paid_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("bookings_arena_request_idx").on(table.arenaId, table.requestId),
    index("bookings_arena_starts_idx").on(table.arenaId, table.startsAt),
    index("bookings_court_starts_idx").on(table.courtId, table.startsAt),
    index("bookings_arena_status_idx").on(table.arenaId, table.status),
    index("bookings_recurring_idx").on(table.recurringBookingId),
    // Só os pedidos sem resposta. Os limites contam os que estão no prazo a cada pedido novo, e
    // sem este índice leriam a tabela toda.
    index("bookings_pending_idx")
      .on(table.expiresAt)
      .where(sql`${table.status} = 'solicitada'`),
    // Os pedidos da página nas últimas 24 horas, para o limite por dia. O telefone vai junto
    // para a contagem não precisar abrir cada reserva.
    index("bookings_online_idx")
      .on(table.arenaId, table.createdAt, table.customerPhone)
      .where(sql`${table.origin} = 'online'`),
    foreignKey({
      columns: [table.arenaId, table.courtId],
      foreignColumns: [courts.arenaId, courts.id],
    }),
    check("bookings_interval", sql`${table.endsAt} > ${table.startsAt}`),
    check("bookings_price", sql`${table.priceCents} >= 0`),
  ],
);

/**
 * Blocos de 30 minutos ocupados. A chave única `(quadra, início)` é o que impede
 * reserva dupla (ADR-0008). Só `modules/bookings/slots.ts` grava aqui.
 */
export const bookingSlots = sqliteTable(
  "booking_slots",
  {
    courtId: text("court_id").notNull(),
    startsAt: integer("starts_at").notNull(),
    bookingId: text("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.courtId, table.startsAt] }),
    index("booking_slots_booking_idx").on(table.bookingId),
    // Fora da grade, 19:00 e 19:15 seriam chaves diferentes e as duas passariam.
    check(
      "booking_slots_grid",
      sql`${table.startsAt} % ${sql.raw(String(BLOCK_MINUTES * 60_000))} = 0`,
    ),
  ],
);
