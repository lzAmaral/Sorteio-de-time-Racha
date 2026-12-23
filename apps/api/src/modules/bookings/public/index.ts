import {
  cancelBookingByLink,
  getAvailability,
  getBookingByLink,
  requestBooking,
} from "@racha/contracts";
import { canTransitionBooking } from "@racha/core";
import type { Db } from "@racha/db";
import { bookings } from "@racha/db/bookings";
import { and, eq } from "drizzle-orm";
import { ApiError } from "../../../errors";
import { route } from "../../../route";
import { findPublishedArena } from "../../arenas";
import { recordEvent } from "../../events";
import { occupySlots, releaseSlots, statusAt } from "../slots";
import type { Booking, ReachedLimit } from "../slots";
import { bookingByLink, findByToken } from "./link";
import { findAvailability, priceRequest } from "./offer";

/**
 * O telefone é de quem digitou, que pode não ser o dono dele: a mensagem não diz quantos
 * pedidos existem, nem em que quadra.
 */
const PENDING_MESSAGES = {
  phone:
    "Esse telefone já tem muitos pedidos esperando resposta. Aguarde a quadra responder, cancele um deles ou fale com ela pelo WhatsApp.",
  arena:
    "Essa quadra já tem muitos pedidos esperando resposta. Fale com ela pelo WhatsApp para combinar o horário.",
  phoneToday:
    "Esse telefone já fez muitos pedidos nas últimas 24 horas. Fale com a quadra pelo WhatsApp para combinar o horário.",
  arenaToday:
    "Essa quadra já recebeu muitos pedidos nas últimas 24 horas. Fale com ela pelo WhatsApp para combinar o horário.",
} satisfies Record<ReachedLimit, string>;

/** Rotas de quem aluga, sem conta (T06). */
export const publicRoutes = [
  route(getAvailability, async ({ params, query, db, now }) =>
    findAvailability(db, await publishedArena(db, params.slug, now), query, now),
  ),

  route(requestBooking, async ({ params, body, db, now }) => {
    const arena = await publishedArena(db, params.slug, now);
    const { customerName, customerPhone, ...request } = body;
    const price = priceRequest(arena, request, now);
    if (price instanceof ApiError) {
      // O pedido pode ter entrado e só a resposta ter se perdido no 4G. Quem repete depois
      // que a regra mudou (passou da antecedência, por exemplo) recebe a reserva que já tem.
      const previous = await findRepeated(db, arena.id, request);
      if (!previous) throw price;
      return bookingByLink(db, previous, now);
    }

    const result = await occupySlots(
      db,
      {
        ...request,
        arenaId: arena.id,
        status: "solicitada",
        origin: "online",
        customerName,
        customerPhone,
        note: null,
        priceCents: price,
        // Vence, no mais tardar, no início do jogo: sem resposta até lá, a reserva não vale, e
        // o dono não confirma um horário que já começou.
        expiresAt: Math.min(now + arena.holdMinutes * 60_000, request.startsAt),
      },
      now,
    );
    if (!result.ok) {
      throw new ApiError(
        result.code,
        result.code === "too_many_pending" ? PENDING_MESSAGES[result.reached] : undefined,
      );
    }
    if (!result.replayed) {
      await recordEvent(db, { name: "reserva_pedida", arenaId: arena.id }, now);
    }
    return bookingByLink(db, result.booking, now);
  }),

  route(getBookingByLink, async ({ params, db, now }) =>
    bookingByLink(db, await findByToken(db, params.token), now),
  ),

  route(cancelBookingByLink, async ({ params, db, now }) => {
    const booking = await findByToken(db, params.token);
    if (booking.status === "cancelada") return bookingByLink(db, booking, now);
    if (!canTransitionBooking(statusAt(booking, now), "cancelada").ok) {
      throw new ApiError("invalid_transition", "Essa reserva não pode mais ser cancelada.");
    }
    if (booking.startsAt <= now) {
      throw new ApiError(
        "invalid_transition",
        "O horário já começou. Para cancelar, fale com a quadra.",
      );
    }
    await releaseSlots(db, [booking.id], "cancelada", now);
    // Lê de novo: o dono pode ter recusado entre a leitura e a gravação.
    const current = await findByToken(db, params.token);
    if (current.status !== "cancelada") throw new ApiError("invalid_transition");
    return bookingByLink(db, current, now);
  }),
];

/** Arena no ar, ou 404. */
async function publishedArena(db: Db, slug: string, now: number) {
  const arena = await findPublishedArena(db, slug, now);
  if (!arena) throw new ApiError("not_found");
  return arena;
}

/** A reserva que este mesmo envio já criou: mesma `requestId`, quadra e horário. */
function findRepeated(
  db: Db,
  arenaId: string,
  request: { requestId: string; courtId: string; startsAt: number; durationMinutes: number },
): Promise<Booking | undefined> {
  return db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.arenaId, arenaId),
        eq(bookings.requestId, request.requestId),
        eq(bookings.courtId, request.courtId),
        eq(bookings.startsAt, request.startsAt),
        eq(bookings.endsAt, request.startsAt + request.durationMinutes * 60_000),
      ),
    )
    .get();
}
