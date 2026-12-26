import { PUBLIC_WINDOW_DAYS } from "@racha/contracts";
import type { Availability, Court } from "@racha/contracts";
import {
  addDays,
  availableStarts,
  bookingPriceCents,
  canBook,
  courtDay,
  localDayInterval,
  ScheduleError,
  utcToLocal,
} from "@racha/core";
import type { Db } from "@racha/db";
import { ApiError } from "../../../errors";
import type { PublishedArena } from "../../arenas";
import { busyIntervals } from "../slots";

/*
 * O que a página pode oferecer. A consulta e o pedido passam pelas mesmas regras: horário
 * mostrado como livre só é recusado se algo mudou entre um e outro.
 */

/** Quando cada quadra abre em um dia de funcionamento e os inícios livres, com o preço. */
export async function findAvailability(
  db: Db,
  arena: PublishedArena,
  { date, durationMinutes }: Pick<Availability, "date" | "durationMinutes">,
  now: number,
): Promise<Availability> {
  const lastDate = lastBookableDate(now);
  // Ontem ainda conta: à 0h30, a madrugada em curso é do dia em que a quadra abriu. Fora da
  // janela a conta nem é feita, porque data extrema (ano 9999) lançaria erro.
  const isOpen =
    arena.acceptingBookings && date >= addDays(today(now), -1) && date <= lastDate;
  const busy = isOpen
    ? await busyIntervals(
        db,
        arena.courts.map(({ id }) => id),
        {
          startsAt: localDayInterval(date).startsAt,
          endsAt: localDayInterval(addDays(date, 2)).endsAt,
        },
        now,
      )
    : [];

  const startsOf = (court: Court) =>
    availableStarts({
      openingHours: court.openingHours,
      busy: busy.filter(({ courtId }) => courtId === court.id),
      date,
      durationMinutes,
      now,
      minLeadMinutes: arena.minLeadMinutes,
    }).flatMap((start) => {
      const priceCents = priceOf(court, start.startsAt, durationMinutes);
      return priceCents === null || start.date > lastDate ? [] : [{ ...start, priceCents }];
    });

  return {
    date,
    durationMinutes,
    bookableFrom: now + arena.minLeadMinutes * 60_000,
    courts: arena.courts.map((court) => ({
      courtId: court.id,
      open: isOpen ? courtDay({ openingHours: court.openingHours, busy: [], date }).open : [],
      starts: isOpen ? startsOf(court) : [],
    })),
  };
}

/** Confere o pedido pelas regras da quadra e devolve o preço, ou o motivo da recusa. */
export function priceRequest(
  arena: PublishedArena,
  request: { courtId: string; startsAt: number; durationMinutes: number },
  now: number,
): number | ApiError {
  const { courtId, startsAt, durationMinutes } = request;
  if (!arena.acceptingBookings) return new ApiError("bookings_paused");
  const court = arena.courts.find(({ id }) => id === courtId);
  if (!court) return new ApiError("not_found");
  if (utcToLocal(startsAt).date > lastBookableDate(now)) {
    return new ApiError(
      "slot_unavailable",
      `Só dá para reservar com até ${PUBLIC_WINDOW_DAYS} dias de antecedência.`,
    );
  }
  const check = canBook({
    openingHours: court.openingHours,
    // Se está livre, quem decide é `occupySlots`, na própria gravação.
    busy: [],
    startsAt,
    durationMinutes,
    now,
    minLeadMinutes: arena.minLeadMinutes,
  });
  if (!check.ok) return new ApiError("slot_unavailable", `${check.message}.`);
  return priceOf(court, startsAt, durationMinutes) ?? new ApiError("slot_unavailable");
}

const today = (now: number) => utcToLocal(now).date;

/** Último dia do calendário que a página aceita. */
const lastBookableDate = (now: number) => addDays(today(now), PUBLIC_WINDOW_DAYS);

/** Preço do horário, ou nulo se algum trecho não tem preço cadastrado. */
function priceOf(
  { priceRules }: Court,
  startsAt: number,
  durationMinutes: number,
): number | null {
  try {
    return bookingPriceCents({ priceRules, startsAt, durationMinutes });
  } catch (error) {
    if (error instanceof ScheduleError && error.code === "faixa-sem-preco") return null;
    throw error;
  }
}
