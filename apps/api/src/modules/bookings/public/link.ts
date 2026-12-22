import type { BookingByLink } from "@racha/contracts";
import { buildPixCode, isRequestExpired, occupiesCourt, PixError } from "@racha/core";
import type { BookingStatus } from "@racha/core";
import type { Db } from "@racha/db";
import { bookings } from "@racha/db/bookings";
import { eq } from "drizzle-orm";
import { ApiError } from "../../../errors";
import { findBookingPlace } from "../../arenas";
import type { BookingPlace } from "../../arenas";
import type { Booking } from "../slots";

/** A reserva do link, ou 404. */
export async function findByToken(db: Db, token: string): Promise<Booking> {
  const booking = await db.select().from(bookings).where(eq(bookings.token, token)).get();
  if (!booking) throw new ApiError("not_found");
  return booking;
}

/**
 * Situação já com o prazo: o banco só grava `expirada` quando outro pedido precisa do
 * horário, então até lá a linha continua `solicitada`.
 */
export const currentStatus = (booking: Booking, now: number): BookingStatus =>
  isRequestExpired(booking, now) ? "expirada" : booking.status;

/** O que o link mostra. Campo a campo, para nome e telefone nunca irem junto. */
export async function bookingByLink(
  db: Db,
  booking: Booking,
  now: number,
): Promise<BookingByLink> {
  const place = await findBookingPlace(db, booking.arenaId, booking.courtId);
  if (!place) throw new ApiError("not_found");
  const { slug, name, address, whatsapp, cancellationPolicy, courtName } = place;
  const status = currentStatus(booking, now);
  const hasDeadline = status === "solicitada" || status === "expirada";
  return {
    token: booking.token,
    status,
    arena: { slug, name, address, whatsapp, cancellationPolicy },
    courtName,
    startsAt: booking.startsAt,
    endsAt: booking.endsAt,
    priceCents: booking.priceCents,
    expiresAt: hasDeadline ? booking.expiresAt : null,
    paid: booking.paidAt !== null,
    pix: pixOf(booking, status, place),
    // A lista de presença é da T12, e a tabela, do módulo `rachas`.
    rachaToken: null,
  };
}

/** Só enquanto a reserva vale e não foi paga: ninguém paga por horário que já perdeu. */
function pixOf(
  { paidAt, priceCents, txid }: Booking,
  status: BookingStatus,
  { pix, city }: BookingPlace,
): BookingByLink["pix"] {
  if (!pix || paidAt !== null || !occupiesCourt(status)) return null;
  const { key, keyType, receiverName } = pix;
  try {
    const code = buildPixCode({
      key,
      keyType,
      name: receiverName,
      city,
      amountCents: priceCents,
      txid,
    });
    return { code, receiverName };
  } catch (error) {
    // Cadastro que não gera código (nome só com símbolos, valor zero) não impede de abrir a
    // reserva: o cliente combina o pagamento pelo WhatsApp da quadra.
    if (error instanceof PixError) return null;
    throw error;
  }
}
