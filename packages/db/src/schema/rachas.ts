import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { bookings } from "./bookings";
import { createdAt, id, updatedAt } from "./columns";

export const rachas = sqliteTable("rachas", {
  id: id(),
  /** Uma lista por reserva: criar de novo devolve a que já existe. */
  bookingId: text("booking_id")
    .notNull()
    .unique()
    .references(() => bookings.id),
  /** Link do grupo: /r/:token. É outro token porque o da reserva permite cancelar. */
  token: text("token").notNull().unique(),
  maxPlayers: integer("max_players").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Nota de jogador não existe aqui, e não deve existir: ela não sai do aparelho. */
export const attendances = sqliteTable(
  "attendances",
  {
    id: id(),
    rachaId: text("racha_id")
      .notNull()
      .references(() => rachas.id, { onDelete: "cascade" }),
    /** UUID criado no aparelho do jogador. Nunca volta em resposta. */
    deviceId: text("device_id").notNull(),
    name: text("name").notNull(),
    goalkeeper: integer("goalkeeper", { mode: "boolean" }).notNull(),
    going: integer("going", { mode: "boolean" }).notNull(),
    /** Quando confirmou. Define a ordem e quem fica na reserva; nulo se não vai. */
    confirmedAt: integer("confirmed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("attendances_racha_device_idx").on(table.rachaId, table.deviceId),
    index("attendances_racha_confirmed_idx").on(table.rachaId, table.confirmedAt),
  ],
);
