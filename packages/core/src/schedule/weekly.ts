import { assertDuration } from "./blocks";
import { ScheduleError } from "./errors";
import { assertIntervals, overlaps, parseGridTime } from "./ranges";
import { addDays, DEFAULT_TIME_ZONE, localToUtc, MINUTE_MS, weekdayOf } from "./time";
import type { Interval, Weekday } from "./types";

/**
 * Uma data do horário fixo. Toda data do período aparece, com a situação dela:
 * - `livre`: pode virar reserva;
 * - `conflito`: sobrepõe as ocupações em `conflicts`;
 * - `hora-inexistente`: o relógio pulou essa hora por causa do horário de verão.
 */
export type WeeklyOccurrence<B extends Interval = Interval> =
  | ({ status: "livre"; date: string } & Interval)
  | ({ status: "conflito"; date: string; conflicts: B[] } & Interval)
  | { status: "hora-inexistente"; date: string };

/**
 * Gera as datas de um horário fixo ("toda quarta, 19h") entre `from` e `until`,
 * inclusive, e aponta quais conflitam. Nada é descartado: quem chama decide o que
 * fazer com cada conflito.
 *
 * O horário segue o relógio da quadra, então 19h continua 19h quando muda o horário
 * de verão. `weekday` é o dia do calendário: 00:30 de sábado é madrugada de sábado.
 *
 * `busy` pode trazer campos a mais (id, nome); eles voltam em `conflicts`. O
 * funcionamento não é conferido: o dono pode fixar um horário fora dele.
 */
export function weeklyOccurrences<B extends Interval>(input: {
  weekday: Weekday;
  /** Início local, "HH:MM", em hora cheia ou meia hora. */
  time: string;
  durationMinutes: number;
  /** Primeira e última data do período, "AAAA-MM-DD". */
  from: string;
  until: string;
  busy: readonly B[];
  /** Fuso da quadra. Padrão: "America/Sao_Paulo". */
  timeZone?: string;
}): WeeklyOccurrence<B>[] {
  const { weekday, time, durationMinutes, busy, timeZone = DEFAULT_TIME_ZONE } = input;
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
    throw new ScheduleError("dia-invalido");
  }
  parseGridTime(time);
  assertDuration(durationMinutes);
  assertIntervals(busy);
  const { from, until } = input;
  const first = addDays(from, (weekday - weekdayOf(from) + 7) % 7);
  weekdayOf(until); // valida a data; a comparação abaixo é de texto
  if (until < from) throw new ScheduleError("periodo-invalido");

  const result: WeeklyOccurrence<B>[] = [];
  for (let date = first; date <= until; date = addDays(date, 7)) {
    const startsAt = startOrNull(date, time, timeZone);
    if (startsAt === null) {
      result.push({ status: "hora-inexistente", date });
      continue;
    }
    const booking = { startsAt, endsAt: startsAt + durationMinutes * MINUTE_MS };
    const conflicts = busy.filter((interval) => overlaps(booking, interval));
    result.push(
      conflicts.length > 0
        ? { status: "conflito", date, ...booking, conflicts }
        : { status: "livre", date, ...booking },
    );
  }
  return result;
}

function startOrNull(date: string, time: string, timeZone: string): number | null {
  try {
    return localToUtc({ date, time }, timeZone);
  } catch (error) {
    if (error instanceof ScheduleError && error.code === "hora-inexistente") return null;
    throw error;
  }
}
