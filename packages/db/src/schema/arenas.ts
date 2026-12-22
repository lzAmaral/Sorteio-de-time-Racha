import type { PixKeyType, Weekday } from "@racha/core";
import { sql } from "drizzle-orm";
import {
  check,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { createdAt, id, updatedAt } from "./columns";
import { user } from "./identity";

export const arenas = sqliteTable(
  "arenas",
  {
    id: id(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id),
    requestId: text("request_id").notNull(),
    /** Endereço público: /q/:slug. */
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    /** Telefone da quadra, "+55…". Só aparece para quem já tem uma reserva. */
    whatsapp: text("whatsapp").notNull(),
    /** Também vai no código Pix. */
    city: text("city").notNull(),
    address: text("address"),
    pixKey: text("pix_key"),
    pixKeyType: text("pix_key_type").$type<PixKeyType>(),
    pixReceiverName: text("pix_receiver_name"),
    cancellationPolicy: text("cancellation_policy"),
    minLeadMinutes: integer("min_lead_minutes").notNull(),
    /** Por quanto tempo um pedido sem confirmação segura o horário. */
    holdMinutes: integer("hold_minutes").notNull(),
    publishedAt: integer("published_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex("arenas_owner_request_idx").on(table.ownerId, table.requestId)],
);

export const courts = sqliteTable(
  "courts",
  {
    id: id(),
    arenaId: text("arena_id")
      .notNull()
      .references(() => arenas.id),
    requestId: text("request_id").notNull(),
    name: text("name").notNull(),
    /** Quadra apagada continua aqui por causa das reservas antigas. */
    archivedAt: integer("archived_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("courts_arena_request_idx").on(table.arenaId, table.requestId),
    // Alvo da chave estrangeira dupla de `bookings`: impede reserva na quadra de outro.
    uniqueIndex("courts_arena_id_idx").on(table.arenaId, table.id),
  ],
);

/** Faixa semanal no formato do core (`WeeklyRange`): a linha entra direto nas funções. */
const weeklyRange = () => ({
  courtId: text("court_id")
    .notNull()
    .references(() => courts.id, { onDelete: "cascade" }),
  weekday: integer("weekday").$type<Weekday>().notNull(),
  start: text("start_time").notNull(),
  end: text("end_time").notNull(),
});

export const openingHours = sqliteTable("opening_hours", weeklyRange(), (table) => [
  primaryKey({ columns: [table.courtId, table.weekday, table.start] }),
]);

export const priceRules = sqliteTable(
  "price_rules",
  { ...weeklyRange(), centsPerHour: integer("cents_per_hour").notNull() },
  (table) => [
    primaryKey({ columns: [table.courtId, table.weekday, table.start] }),
    check("price_rules_positive", sql`${table.centsPerHour} > 0`),
  ],
);
