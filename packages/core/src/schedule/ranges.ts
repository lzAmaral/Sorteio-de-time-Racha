import { BLOCK_MINUTES } from "./blocks";
import { check, ScheduleError } from "./errors";
import type { ScheduleCheck } from "./errors";
import {
  addDays,
  assertInstant,
  boundaryToUtc,
  DAY_MINUTES,
  parseTime,
  utcToLocal,
  weekdayOf,
} from "./time";
import type { Interval, OpeningHours, PriceRule, WeeklyRange } from "./types";

/**
 * Valida o funcionamento antes de salvar, sem lançar erro: formato, grade de
 * 30 minutos e sobreposição (inclusive da madrugada de sábado com o domingo).
 */
export function checkOpeningHours(openingHours: readonly OpeningHours[]): ScheduleCheck {
  return check(() => assertNoOverlap(openingHours));
}

/** O mesmo que `checkOpeningHours`, mais o preço: centavos inteiros acima de zero. */
export function checkPriceRules(priceRules: readonly PriceRule[]): ScheduleCheck {
  return check(() => {
    priceRules.forEach(assertPrice);
    assertNoOverlap(priceRules);
  });
}

export function assertPrice({ centsPerHour }: PriceRule): void {
  if (!Number.isSafeInteger(centsPerHour) || centsPerHour <= 0) {
    throw new ScheduleError("preco-invalido");
  }
}

/** Faixa semanal aplicada a uma data de verdade. */
export interface DatedRange<R extends WeeklyRange> extends Interval {
  range: R;
}

/** Aplica as faixas a cada dia de `from` a `until` (inclusive), em ordem de início. */
export function rangesOnDates<R extends WeeklyRange>(
  ranges: readonly R[],
  from: string,
  until: string,
  timeZone: string,
): DatedRange<R>[] {
  const parsed = ranges.map((range) => ({ range, ...parseRange(range) }));
  const result: DatedRange<R>[] = [];
  for (let date = from; date <= until; date = addDays(date, 1)) {
    const weekday = weekdayOf(date);
    for (const { range, start, end } of parsed) {
      if (range.weekday !== weekday) continue;
      const startsAt = boundaryToUtc(date, start, timeZone);
      const endsAt = boundaryToUtc(date, end, timeZone);
      // Faixa inteira dentro de uma hora inexistente não acontece nesse dia.
      if (startsAt < endsAt) result.push({ range, startsAt, endsAt });
    }
  }
  return result.sort((a, b) => a.startsAt - b.startsAt);
}

/** Aplica as faixas aos dias que um intervalo toca, em ordem de início. */
export function rangesDuring<R extends WeeklyRange>(
  ranges: readonly R[],
  { startsAt, endsAt }: Interval,
  timeZone: string,
): DatedRange<R>[] {
  // Começa na véspera por causa da faixa que passa da meia-noite.
  const from = addDays(utcToLocal(startsAt, timeZone).date, -1);
  return rangesOnDates(ranges, from, utcToLocal(endsAt, timeZone).date, timeZone);
}

/** Junta intervalos que se tocam ou se sobrepõem. Espera a entrada em ordem de início. */
export function mergeIntervals(sorted: readonly Interval[]): Interval[] {
  const merged: Interval[] = [];
  for (const { startsAt, endsAt } of sorted) {
    const last = merged[merged.length - 1];
    if (last && startsAt <= last.endsAt) {
      last.endsAt = Math.max(last.endsAt, endsAt);
    } else {
      merged.push({ startsAt, endsAt });
    }
  }
  return merged;
}

/** Encostar não é sobrepor: o fim do intervalo não faz parte dele. */
export function overlaps(a: Interval, b: Interval): boolean {
  return a.startsAt < b.endsAt && b.startsAt < a.endsAt;
}

export function assertIntervals(intervals: readonly Interval[]): void {
  for (const { startsAt, endsAt } of intervals) {
    assertInstant(startsAt);
    assertInstant(endsAt);
    if (endsAt <= startsAt) throw new ScheduleError("intervalo-invalido");
  }
}

/** "HH:MM" na grade de 30 minutos → minutos desde a meia-noite. */
export function parseGridTime(time: string): number {
  const minutes = parseTime(time);
  if (minutes % BLOCK_MINUTES !== 0) throw new ScheduleError("fora-da-grade");
  return minutes;
}

/** Minutos desde a meia-noite do dia da faixa; `end` passa de 24h se virar o dia. */
export function parseRange({ weekday, start, end }: WeeklyRange): { start: number; end: number } {
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
    throw new ScheduleError("dia-invalido");
  }
  const from = parseGridTime(start);
  const to = parseGridTime(end) || DAY_MINUTES;
  if (from === to) throw new ScheduleError("faixa-invalida");
  return { start: from, end: to < from ? to + DAY_MINUTES : to };
}

function assertNoOverlap(ranges: readonly WeeklyRange[]): void {
  const week = ranges
    .map((range) => {
      const { start, end } = parseRange(range);
      const day = range.weekday * DAY_MINUTES;
      return { start: day + start, end: day + end };
    })
    .sort((a, b) => a.start - b.start);
  week.forEach((current, i) => {
    // Depois da última faixa da semana vem a primeira da semana seguinte.
    const nextStart = week[i + 1]?.start ?? week[0]!.start + 7 * DAY_MINUTES;
    if (current.end > nextStart) throw new ScheduleError("faixas-sobrepostas");
  });
}
