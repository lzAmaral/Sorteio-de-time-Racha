import { BLOCK_MINUTES, BLOCK_MS } from "./blocks";
import { assertIntervals, mergeIntervals, overlaps, rangesOnDates } from "./ranges";
import { addDays, DAY_MINUTES, DEFAULT_TIME_ZONE, localDayInterval, MINUTE_MS, utcToLocal } from "./time";
import type { Interval, LocalDateTime, OpeningHours } from "./types";

/*
 * A agenda do dono, um dia por vez. O dia é sempre o de **funcionamento**, como em
 * `availableStarts`: a 1h de sábado de quem abriu na sexta está na sexta.
 */

const HOUR_MS = 60 * MINUTE_MS;

interface CourtHours {
  openingHours: readonly OpeningHours[];
  /** Dia de funcionamento, "AAAA-MM-DD". */
  date: string;
  /** Fuso da quadra. Padrão: "America/Sao_Paulo". */
  timeZone?: string;
}

/**
 * Em qual dia da agenda a reserva aparece: na véspera, se a quadra abriu na véspera e ainda
 * estava aberta; senão, no dia do calendário. Reserva fora do funcionamento cai neste caso.
 */
export function operatingDateOf({
  openingHours,
  startsAt,
  timeZone = DEFAULT_TIME_ZONE,
}: Omit<CourtHours, "date"> & { startsAt: number }): string {
  const { date } = utcToLocal(startsAt, timeZone);
  const eve = addDays(date, -1);
  const isFromEve = rangesOnDates(openingHours, eve, eve, timeZone).some(
    (range) => range.startsAt <= startsAt && startsAt < range.endsAt,
  );
  return isFromEve ? eve : date;
}

/** Um dia de uma quadra: quando abre e o que sobrou livre. */
export interface CourtDay {
  /** Em ordem, com as faixas coladas já juntas. Vazio: fechada. */
  open: Interval[];
  /**
   * Os buracos, de hora em hora a partir do começo de cada um. A meia hora que sobra fica com
   * o último pedaço; só o buraco de 30 minutos vira um pedaço de 30.
   */
  free: Interval[];
}

export function courtDay({
  openingHours,
  busy,
  date,
  timeZone = DEFAULT_TIME_ZONE,
}: CourtHours & { busy: readonly Interval[] }): CourtDay {
  assertIntervals(busy);
  const open = mergeIntervals(rangesOnDates(openingHours, date, date, timeZone));
  const taken = mergeIntervals([...busy].sort((a, b) => a.startsAt - b.startsAt));
  return { open, free: open.flatMap((range) => holesIn(range, taken).flatMap(splitByHour)) };
}

function holesIn(range: Interval, taken: readonly Interval[]): Interval[] {
  const holes: Interval[] = [];
  let from = range.startsAt;
  for (const interval of taken) {
    if (!overlaps(interval, range)) continue;
    if (interval.startsAt > from) holes.push({ startsAt: from, endsAt: interval.startsAt });
    from = Math.max(from, interval.endsAt);
  }
  if (from < range.endsAt) holes.push({ startsAt: from, endsAt: range.endsAt });
  return holes;
}

function splitByHour({ startsAt, endsAt }: Interval): Interval[] {
  const hours = Math.max(1, Math.floor((endsAt - startsAt) / HOUR_MS));
  return Array.from({ length: hours }, (_, i) => ({
    startsAt: startsAt + i * HOUR_MS,
    endsAt: i === hours - 1 ? endsAt : startsAt + (i + 1) * HOUR_MS,
  }));
}

export const DAY_PERIODS = ["manha", "tarde", "noite"] as const;
export type DayPeriod = (typeof DAY_PERIODS)[number];

export interface PeriodSummary {
  period: DayPeriod;
  /** Horários de uma hora que ainda dá para reservar, somando as quadras. Zero é lotado. */
  free: number;
  /** O primeiro deles, ou nulo se não houver. */
  firstFreeAt: number | null;
}

/**
 * Responde "tem horário hoje à noite?" para todas as quadras juntas. Só traz o período em que
 * alguma abre e que ainda não acabou. A madrugada conta como noite. Lista vazia: fechado, ou
 * o dia já passou.
 */
export function summarizePeriods(
  courts: readonly CourtDay[],
  { date, now, timeZone = DEFAULT_TIME_ZONE }: { date: string; now: number; timeZone?: string },
): PeriodSummary[] {
  const midnight = localDayInterval(date, timeZone).startsAt;
  const limits = [-Infinity, midnight + 12 * HOUR_MS, midnight + 18 * HOUR_MS, Infinity];
  return DAY_PERIODS.flatMap((period, i) => {
    const span = { startsAt: Math.max(limits[i]!, now), endsAt: limits[i + 1]! };
    const isOver = span.startsAt >= span.endsAt;
    if (isOver || !courts.some(({ open }) => open.some((range) => overlaps(range, span)))) return [];
    const starts = courts
      .flatMap(({ free }) => free)
      .filter(({ startsAt, endsAt }) => endsAt - startsAt >= HOUR_MS && isWithin(startsAt, span))
      .map(({ startsAt }) => startsAt);
    return [
      { period, free: starts.length, firstFreeAt: starts.length > 0 ? Math.min(...starts) : null },
    ];
  });
}

const isWithin = (at: number, { startsAt, endsAt }: Interval) => startsAt <= at && at < endsAt;

/** Início que o dono pode escolher. `date` e `time` são os do relógio. */
export interface DayStart extends LocalDateTime {
  startsAt: number;
}

/**
 * Todos os inícios de um dia, livres ou não, para o dono escolher: primeiro os de quando a
 * quadra está aberta, até a madrugada, e depois os de fora do funcionamento, que ele também
 * pode usar. Cada horário aparece em um dia só: a 0h30 da noite de sexta não está no sábado.
 */
export function dayStarts({ openingHours, date, timeZone = DEFAULT_TIME_ZONE }: CourtHours): {
  open: DayStart[];
  closed: DayStart[];
} {
  const toStart = (startsAt: number): DayStart => ({ startsAt, ...utcToLocal(startsAt, timeZone) });
  const open = rangesOnDates(openingHours, date, date, timeZone).flatMap(blocksOf);
  const isOpen = new Set(open);
  const closed = blocksOf(localDayInterval(date, timeZone)).filter(
    (startsAt) =>
      !isOpen.has(startsAt) && operatingDateOf({ openingHours, startsAt, timeZone }) === date,
  );
  return { open: open.map(toStart), closed: closed.map(toStart) };
}

function blocksOf({ startsAt, endsAt }: Interval): number[] {
  const first = Math.ceil(startsAt / BLOCK_MS) * BLOCK_MS;
  const length = Math.max(0, Math.ceil((endsAt - first) / BLOCK_MS));
  return Array.from({ length }, (_, i) => first + i * BLOCK_MS);
}

/**
 * Quanto a reserva pode durar a partir de um início sem bater em outra, em minutos. Zero se o
 * próprio início está ocupado. O teto é o de toda reserva: 24 horas.
 */
export function longestDuration(startsAt: number, busy: readonly Interval[]): number {
  const first = { startsAt, endsAt: startsAt + BLOCK_MINUTES * MINUTE_MS };
  if (busy.some((interval) => overlaps(first, interval))) return 0;
  const next = Math.min(
    ...busy.filter((interval) => interval.startsAt > startsAt).map((interval) => interval.startsAt),
  );
  return Math.min(DAY_MINUTES, (next - startsAt) / MINUTE_MS);
}
