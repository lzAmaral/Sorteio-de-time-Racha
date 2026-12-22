import type { bookingPatch, manualBookingInput } from "@racha/contracts";
import type { Db } from "@racha/db";
import { bookings } from "@racha/db/bookings";
import { and, eq } from "drizzle-orm";
import type * as z from "zod";
import { ApiError } from "../../../errors";
import { recordEvent } from "../../events";
import { completeBooking, confirmBooking, occupySlots, releaseSlots } from "../slots";
import type { Booking, BookingDetails } from "../slots";
import { statusAt } from "./agenda";
import { ownCourt, tablePrice } from "./court";

/**
 * Reserva por telefone ou no balcão, já confirmada. Funcionamento, antecedência e horário que
 * já começou não impedem: são regras para o cliente, e quem lança é o dono. Só não entra em
 * cima de outra reserva.
 */
export async function createManualBooking(
  db: Db,
  arenaId: string,
  { priceCents, ...data }: z.output<typeof manualBookingInput>,
  now: number,
): Promise<Booking> {
  const court = await ownCourt(db, arenaId, data.courtId);
  const result = await occupySlots(
    db,
    {
      ...data,
      arenaId,
      priceCents: priceCents ?? tablePrice(court, data.startsAt, data.durationMinutes),
      status: "confirmada",
      origin: "manual",
      expiresAt: null,
    },
    now,
  );
  if (result.ok) return result.booking;
  throw result.code === "slot_taken"
    ? new ApiError("slot_taken", "Já existe uma reserva ou um pedido nesse horário.")
    : new ApiError(result.code);
}

/**
 * Muda estado, pagamento e observação de uma vez: cada caminho é uma gravação só, com o
 * estado esperado na condição. Repetir a mesma mudança não é erro.
 */
export async function changeBooking(
  db: Db,
  bookingId: string,
  { status, paid, note }: z.output<typeof bookingPatch>,
  now: number,
): Promise<Booking> {
  const current = await readBooking(db, bookingId);
  const details: BookingDetails = {
    ...(note !== undefined && { note }),
    // Marcar de novo mantém a data em que foi pago.
    ...(paid !== undefined && { paidAt: paid ? (current.paidAt ?? now) : null }),
  };
  const changed = status && (await changeStatus(db, current, status, details, now));
  if (changed) return changed;

  // Sem estado no pedido, ou já no estado pedido. Em outro estado, não acha a linha.
  const [saved] = await db
    .update(bookings)
    .set({ ...details, updatedAt: now })
    .where(and(eq(bookings.id, bookingId), status && eq(bookings.status, status)))
    .returning();
  if (!saved) throw new ApiError("invalid_transition");
  return saved;
}

/** Devolve a reserva se o estado mudou agora; `undefined` se não havia o que mudar. */
async function changeStatus(
  db: Db,
  current: Booking,
  to: NonNullable<z.output<typeof bookingPatch>["status"]>,
  details: BookingDetails,
  now: number,
): Promise<Booking | undefined> {
  // Vale para qualquer resposta ao pedido: a tela já o mostra como `expirada`.
  if (statusAt(current, now) === "expirada") throw new ApiError("request_expired");
  switch (to) {
    case "confirmada": {
      const result = await confirmBooking(db, current.id, now, details);
      if (!result.ok) throw new ApiError(result.code);
      if (result.replayed) return undefined;
      const { arenaId, origin } = result.booking;
      if (origin === "online") {
        await recordEvent(db, { name: "reserva_confirmada", arenaId }, now);
      }
      return result.booking;
    }
    case "concluida":
      // Concluída não volta atrás nem solta o horário: um toque errado o prenderia de vez.
      if (current.startsAt > now) {
        throw new ApiError(
          "invalid_transition",
          "Só dá para concluir a reserva depois que ela começar.",
        );
      }
      return completeBooking(db, current.id, now, details);
    case "recusada":
    case "cancelada": {
      const [released] = await releaseSlots(db, [current.id], to, now, details);
      return released === undefined ? undefined : readBooking(db, released);
    }
  }
}

async function readBooking(db: Db, bookingId: string): Promise<Booking> {
  const booking = await db.select().from(bookings).where(eq(bookings.id, bookingId)).get();
  if (!booking) throw new ApiError("not_found");
  return booking;
}
