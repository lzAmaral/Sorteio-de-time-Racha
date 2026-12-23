import { mergeIntervals } from "@racha/core";
import type { Interval } from "@racha/core";

const HOUR_MS = 60 * 60_000;
export const HOUR_PX = 52;
/** Altura do trecho em que nada abre e não há reserva, qualquer que seja a duração. */
const GAP_PX = 36;

/** Um trecho do dia e onde ele fica na tela. */
export interface Band extends Interval {
  top: number;
  height: number;
  /** Ninguém abre e nada está marcado: aparece encolhido. */
  isGap: boolean;
}

/**
 * O dia na vertical. A hora tem sempre a mesma altura, então um buraco grande parece grande.
 * Só o trecho em que tudo está fechado encolhe, como a pausa do almoço.
 */
export function bandsOf(intervals: readonly Interval[], from = -Infinity): Band[] {
  const shown = mergeIntervals([...intervals].sort((a, b) => a.startsAt - b.startsAt))
    .filter(({ endsAt }) => endsAt > from)
    .map(({ startsAt, endsAt }) => ({ startsAt: Math.max(startsAt, from), endsAt }));
  const bands: Band[] = [];
  let top = 0;
  const push = (startsAt: number, endsAt: number, isGap: boolean) => {
    const height = isGap ? GAP_PX : ((endsAt - startsAt) / HOUR_MS) * HOUR_PX;
    bands.push({ startsAt, endsAt, top, height, isGap });
    top += height;
  };
  shown.forEach(({ startsAt, endsAt }, i) => {
    const previous = shown[i - 1];
    if (previous) push(previous.endsAt, startsAt, true);
    push(startsAt, endsAt, false);
  });
  return bands;
}

export function heightOf(bands: readonly Band[]): number {
  const last = bands.at(-1);
  return last ? last.top + last.height : 0;
}

/** Onde um instante fica, em pixels. Fora do que está na tela, fica na ponta mais próxima. */
export function topOf(bands: readonly Band[], at: number): number {
  const band = bands.find(({ endsAt }) => at < endsAt);
  if (!band) return heightOf(bands);
  const progress = Math.max(0, (at - band.startsAt) / (band.endsAt - band.startsAt));
  return band.top + progress * band.height;
}

/** Horas cheias de cada trecho, para o eixo. */
export const hoursOf = (bands: readonly Band[]): number[] =>
  bands
    .filter(({ isGap }) => !isGap)
    .flatMap(({ startsAt, endsAt }) => {
      const first = Math.ceil(startsAt / HOUR_MS) * HOUR_MS;
      const count = Math.max(0, Math.floor((endsAt - first) / HOUR_MS) + 1);
      return Array.from({ length: count }, (_, i) => first + i * HOUR_MS);
    });

export const floorHour = (at: number) => Math.floor(at / HOUR_MS) * HOUR_MS;
