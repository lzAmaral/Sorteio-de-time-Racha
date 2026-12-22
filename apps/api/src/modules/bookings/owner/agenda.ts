import type { Agenda, agendaQuery, Booking } from "@racha/contracts";
import { isRequestExpired, localDayInterval } from "@racha/core";
import type { BookingStatus } from "@racha/core";
import type { Db } from "@racha/db";
import { bookings } from "@racha/db/bookings";
import { and, eq, gt, gte, isNull, lt, or, sql } from "drizzle-orm";
import type * as z from "zod";
import type { Booking as BookingRow } from "../slots";

/** Situação agora: o pedido vencido só vira `expirada` no banco quando alguém toma o horário. */
export const statusAt = (row: BookingRow, now: number): BookingStatus =>
  isRequestExpired(row, now) ? "expirada" : row.status;

/** A linha do banco como o dono vê. */
export function toBooking(row: BookingRow, now: number): Booking {
  const { arenaId: _, requestId: __, txid: ___, updatedAt: ____, ...booking } = row;
  return { ...booking, status: statusAt(row, now) };
}

/**
 * Os dias são os do calendário, da meia-noite à meia-noite: a mesma arena tem quadras que
 * fecham em horas diferentes, e o dono lança reserva até fora do funcionamento. Para mostrar
 * a noite que passa da meia-noite, a tela pede também o dia seguinte.
 */
export async function readAgenda(
  db: Db,
  arenaId: string,
  { from, until }: z.output<typeof agendaQuery>,
  now: number,
): Promise<Agenda> {
  const ofArena = eq(bookings.arenaId, arenaId);
  const [inPeriod, pending] = await db.batch([
    db
      .select()
      .from(bookings)
      .where(
        and(
          ofArena,
          gte(bookings.startsAt, localDayInterval(from).startsAt),
          lt(bookings.startsAt, localDayInterval(until).endsAt),
        ),
      )
      .orderBy(bookings.startsAt, bookings.createdAt, bookings.id),
    db
      .select()
      .from(bookings)
      .where(
        and(
          ofArena,
          eq(bookings.status, "solicitada"),
          or(isNull(bookings.expiresAt), gt(bookings.expiresAt, now)),
        ),
      )
      .orderBy(sql`${bookings.expiresAt} nulls last`, bookings.createdAt, bookings.id),
  ]);
  return {
    bookings: inPeriod.map((row) => toBooking(row, now)),
    pending: pending.map((row) => toBooking(row, now)),
  };
}
