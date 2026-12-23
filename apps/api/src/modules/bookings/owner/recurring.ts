import type { recurringBookingInput, RecurringBookingResult } from "@racha/contracts";
import { addDays, localDayInterval, ScheduleError, weeklyOccurrences } from "@racha/core";
import type { Interval, WeeklyOccurrence } from "@racha/core";
import type { Db } from "@racha/db";
import { bookings, recurringBookings } from "@racha/db/bookings";
import { and, eq, gt } from "drizzle-orm";
import type * as z from "zod";
import { ApiError } from "../../../errors";
import { busyIntervals, MAX_PER_DAY, occupyRecurringSlots, releaseSlots } from "../slots";
import type { RecurringBooking } from "../slots";
import { ownCourt, tablePrice } from "./court";

type Input = z.output<typeof recurringBookingInput>;

/** Quantas vezes tenta gravar se perder a disputa. Mantém a rota longe das 50 consultas. */
const MAX_ATTEMPTS = 3;

/**
 * Cria o horário fixo, com uma reserva confirmada por data. Se alguma data for ocupada entre
 * a conta e a gravação, refaz a conta: a resposta traz sempre os conflitos de agora.
 */
export async function createRecurringBooking(
  db: Db,
  arenaId: string,
  { skipConflicts, priceCents, ...data }: Input,
  now: number,
): Promise<RecurringBookingResult> {
  const { courtId, durationMinutes } = data;
  const court = await ownCourt(db, arenaId, courtId);
  const period = {
    startsAt: localDayInterval(data.from).startsAt,
    // A última data pode terminar no dia seguinte.
    endsAt: localDayInterval(addDays(data.until, 1)).endsAt,
  };

  for (let attempt = 1; ; attempt++) {
    const busy = await busyIntervals(db, [courtId], period, now);
    // Nesta ordem: se um envio repetido entrou antes da consulta acima, os "conflitos" são as
    // datas dele mesmo, e esta consulta já o encontra.
    const previous = await findByRequest(db, arenaId, data.requestId);
    if (previous) return replay(db, previous, data);

    const dates = datesOf(data, busy);
    if (!dates.some((date) => "startsAt" in date && date.startsAt > now)) {
      throw new ApiError("invalid_input", "Não há data futura nesse dia da semana e período.");
    }
    const free = dates.filter((date) => date.status === "livre");
    const [first] = free;
    const blocked = !first || (free.length < dates.length && !skipConflicts);
    if (blocked || attempt > MAX_ATTEMPTS) {
      return { created: false, occurrences: dates.map(situation) };
    }

    // Mesmo dia da semana e mesma hora: a tabela dá o mesmo preço em todas as datas.
    const price = priceCents ?? tablePrice(court, first.startsAt, durationMinutes);
    const result = await occupyRecurringSlots(
      db,
      { ...data, arenaId },
      free.map(({ startsAt }) => ({ startsAt, priceCents: price })),
      now,
    );
    if (!result.ok && result.code === "limit_reached") {
      throw new ApiError(
        "limit_reached",
        `Você já criou ${MAX_PER_DAY.recurring} horários fixos nas últimas 24 horas. Continue amanhã.`,
      );
    }
    if (!result.ok) continue;
    if (result.replayed) return replay(db, result.recurring, data);
    return { created: true, id: result.recurring.id, occurrences: dates.map(situation) };
  }
}

/**
 * Cancela as datas que ainda não começaram e devolve quantas foram. A que está em andamento
 * fica: já começou, e o dono pode cancelá-la sozinha na agenda.
 */
export async function cancelRecurringBooking(
  db: Db,
  recurringId: string,
  now: number,
): Promise<number> {
  const future = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.recurringBookingId, recurringId), gt(bookings.startsAt, now)));
  const cancelled = await releaseSlots(
    db,
    future.map(({ id }) => id),
    "cancelada",
    now,
  );
  await db
    .update(recurringBookings)
    .set({ cancelledAt: now, updatedAt: now })
    .where(eq(recurringBookings.id, recurringId));
  return cancelled.length;
}

const situation = ({ date, status }: WeeklyOccurrence) => ({ date, status });

function datesOf(
  data: Pick<Input, "weekday" | "time" | "durationMinutes" | "from" | "until">,
  busy: readonly Interval[],
): WeeklyOccurrence[] {
  try {
    return weeklyOccurrences({ ...data, busy });
  } catch (error) {
    // O contrato só confere a forma da hora; 19:15 é recusado aqui.
    if (error instanceof ScheduleError) throw new ApiError("invalid_input", error.message);
    throw error;
  }
}

const findByRequest = (db: Db, arenaId: string, requestId: string) =>
  db
    .select()
    .from(recurringBookings)
    .where(
      and(eq(recurringBookings.arenaId, arenaId), eq(recurringBookings.requestId, requestId)),
    )
    .get();

const SAME = ["courtId", "weekday", "time", "durationMinutes", "from", "until"] as const;

/** O que o primeiro envio respondeu: data sem reserva é a que foi pulada por conflito. */
async function replay(
  db: Db,
  recurring: RecurringBooking,
  data: Pick<Input, (typeof SAME)[number]>,
): Promise<RecurringBookingResult> {
  if (SAME.some((field) => recurring[field] !== data[field])) {
    throw new ApiError("request_id_reused");
  }
  const rows = await db
    .select({ startsAt: bookings.startsAt })
    .from(bookings)
    .where(eq(bookings.recurringBookingId, recurring.id));
  const created = new Set(rows.map(({ startsAt }) => startsAt));
  return {
    created: true,
    id: recurring.id,
    occurrences: datesOf(recurring, []).map((date) => ({
      date: date.date,
      status: "startsAt" in date && !created.has(date.startsAt) ? "conflito" : date.status,
    })),
  };
}
