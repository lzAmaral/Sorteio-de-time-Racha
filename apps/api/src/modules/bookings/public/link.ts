import type { BookingByLink } from "@racha/contracts";
import { buildPixCode, occupiesCourt, PixError } from "@racha/core";
import type { BookingStatus } from "@racha/core";
import type { Db } from "@racha/db";
import { bookings } from "@racha/db/bookings";
import { eq } from "drizzle-orm";
import { ApiError } from "../../../errors";
import { findBookingPlace } from "../../arenas";
import type { BookingPlace } from "../../arenas";
import { statusAt } from "../slots";
import type { Booking } from "../slots";

/** A reserva do link, ou 404. */
export async function findByToken(db: Db, token: string): Promise<Booking> {
  const booking = await db.select().from(bookings).where(eq(bookings.token, token)).get();
  if (!booking) throw new ApiError("not_found");
  return booking;
}

/** O jogo de uma reserva, para outro módulo. Quem reservou, valor e token ficam de fora. */
export type BookedGame = Pick<
  Booking,
  "id" | "arenaId" | "courtId" | "status" | "startsAt" | "endsAt"
>;

/** O jogo do link da reserva ou, para quem já guardou, do ID dela. 404 se não existe. */
export async function findGame(
  db: Db,
  by: { token: string } | { id: string },
  now: number,
): Promise<BookedGame> {
  const where = "token" in by ? eq(bookings.token, by.token) : eq(bookings.id, by.id);
  const booking = await db.select().from(bookings).where(where).get();
  if (!booking) throw new ApiError("not_found");
  const { id, arenaId, courtId, startsAt, endsAt } = booking;
  return { id, arenaId, courtId, status: statusAt(booking, now), startsAt, endsAt };
}

type FindRachaToken = (db: Db, bookingId: string) => Promise<string | null>;
let findRachaToken: FindRachaToken = async () => null;

/**
 * O módulo `rachas` depende deste, então este não pode importar o dele: seria um ciclo. Em
 * vez disso, `rachas` entrega aqui, ao carregar, a função que acha o link da lista.
 */
export function provideRachaToken(find: FindRachaToken): void {
  findRachaToken = find;
}

/** O que o link mostra. Campo a campo, para nome e telefone nunca irem junto. */
export async function bookingByLink(
  db: Db,
  booking: Booking,
  now: number,
): Promise<BookingByLink> {
  const [place, rachaToken] = await Promise.all([
    findBookingPlace(db, booking.arenaId, booking.courtId),
    findRachaToken(db, booking.id),
  ]);
  if (!place) throw new ApiError("not_found");
  const { slug, name, address, whatsapp, cancellationPolicy, courtName } = place;
  const status = statusAt(booking, now);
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
    rachaToken,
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
