import { BLOCK_MINUTES } from "./blocks";
import { parseGridTime, parseRange } from "./ranges";
import { DAY_MINUTES } from "./time";
import type { OpeningHours, PriceRule, Weekday, WeeklyRange } from "./types";

/*
 * O jeito como o dono fala ("todo dia das 18h à 1h, R$ 120 a hora, sábado R$ 150") e o jeito
 * como a agenda guarda (uma faixa por dia, sem sobreposição e sem buraco), com o caminho de
 * ida para salvar e o de volta para editar.
 *
 * Aqui o dia é sempre o de **funcionamento**: a 1h de sábado de quem abriu na sexta é de
 * sexta. É assim que o dono pensa, e é por isso que o preço de sábado não vale nela.
 */

const WEEK_MINUTES = 7 * DAY_MINUTES;

/** De segunda a domingo: a ordem em que se fala da semana, com o fim de semana junto. */
const WEEK: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 0];

/** Dias que abrem e fecham na mesma hora. `end` menor que `start` passa da meia-noite. */
export interface HoursGroup {
  weekdays: Weekday[];
  start: string;
  end: string;
}

/** Horário com valor diferente do de sempre: à noite, no fim de semana. */
export interface PriceException {
  weekdays: Weekday[];
  /** Nulo: desde a hora de abrir, qualquer que seja ela em cada dia. */
  start: string | null;
  /** Nulo: até a hora de fechar. */
  end: string | null;
  centsPerHour: number;
}

export interface PricePlan {
  /** Vale em todo horário aberto fora das exceções. Nulo: ainda não informado. */
  centsPerHour: number | null;
  /** Quando duas valem na mesma hora, fica a última da lista. */
  exceptions: PriceException[];
}

/** Dias com os mesmos valores, e quanto custa a hora em cada parte do dia. */
export interface DayPrices {
  weekdays: Weekday[];
  /** Em ordem. `centsPerHour` nulo é horário aberto sem preço. */
  parts: { start: string; end: string; centsPerHour: number | null }[];
}

export function openingHoursFromGroups(groups: readonly HoursGroup[]): OpeningHours[] {
  return groups
    .flatMap(({ weekdays, start, end }) =>
      weekdays.map((weekday) => ({ weekday, start, end })),
    )
    .sort(byWeekday);
}

/** O caminho de volta de `openingHoursFromGroups`. O grupo com mais dias vem primeiro. */
export function groupOpeningHours(openingHours: readonly OpeningHours[]): HoursGroup[] {
  const groups: HoursGroup[] = [];
  for (const { weekday, start, end } of [...openingHours].sort(byWeekday)) {
    const same = groups.find((group) => group.start === start && group.end === end);
    if (same) same.weekdays.push(weekday);
    else groups.push({ weekdays: [weekday], start, end });
  }
  return groups.sort((a, b) => b.weekdays.length - a.weekdays.length);
}

/**
 * O primeiro par de dias em que um ainda está aberto quando o outro abre, como sexta até 3h
 * com sábado a partir das 2h. Com o mesmo dia duas vezes, são duas faixas dele que se cruzam.
 */
export function overlappingDays(
  openingHours: readonly OpeningHours[],
): [Weekday, Weekday] | null {
  const spans = openingHours
    .map((range) => ({ weekday: range.weekday, ...weekSpan(range) }))
    .sort((a, b) => a.from - b.from);
  for (const [i, current] of spans.entries()) {
    const next = spans[i + 1] ?? { ...spans[0]!, from: spans[0]!.from + WEEK_MINUTES };
    if (current.to > next.from) return [current.weekday, next.weekday];
  }
  return null;
}

/**
 * Tabela de preços para salvar. Só cobre horário aberto, e não deixa sobreposição. Horário
 * sem preço fica de fora: antes de salvar, procure por ele em `weeklyPrices`.
 *
 * Refaça a tabela sempre que o funcionamento mudar. Como a exceção pode ir "até fechar", ela
 * acompanha a hora nova.
 */
export function priceRulesFromPlan(
  openingHours: readonly OpeningHours[],
  { centsPerHour, exceptions }: PricePlan,
): PriceRule[] {
  const days = openDays(openingHours);
  const windows = exceptions
    .flatMap((exception) =>
      days
        .filter(({ weekday }) => exception.weekdays.includes(weekday))
        .map((day) => {
          const { from, to } = exceptionSpan(exception, day);
          const start = day.weekday * DAY_MINUTES;
          return { from: start + from, to: start + to, price: exception.centsPerHour };
        }),
    )
    .reverse();
  const priceAt = (minute: number) =>
    windows.find((window) => contains(window, minute))?.price ?? centsPerHour;

  return days.flatMap((day) =>
    day.spans
      .flatMap((span) => pricedParts(day.weekday, [span], priceAt))
      .flatMap(({ from, to, centsPerHour }) =>
        centsPerHour === null ? [] : [{ ...toRange(day.weekday, from, to), centsPerHour }],
      ),
  );
}

/**
 * O caminho de volta de `priceRulesFromPlan`, para editar o que está salvo. A mesma tabela
 * pode ser contada de mais de um jeito; fica o que usa menos exceções e, no empate, o que
 * trata noite e dia inteiro como exceção. Horário aberto sem preço recebe o valor de sempre.
 */
export function pricePlanFromRules(
  openingHours: readonly OpeningHours[],
  priceRules: readonly PriceRule[],
): PricePlan {
  const days = openDays(openingHours);
  const parts = days.flatMap((day) =>
    pricedParts(day.weekday, day.spans, ruleAt(priceRules)).flatMap(
      ({ from, to, centsPerHour }) =>
        centsPerHour === null ? [] : [{ day, from, to, centsPerHour }],
    ),
  );

  const plans = [...new Set(parts.map((part) => part.centsPerHour))].map((centsPerHour) => {
    const [usual, others] = [true, false].map((isUsual) =>
      parts.filter((part) => (part.centsPerHour === centsPerHour) === isUsual),
    ) as [DayPart[], DayPart[]];
    const exceptions = groupExceptions(others);
    return {
      plan: { centsPerHour, exceptions },
      // Do que mais importa ao que menos importa; menor é melhor.
      cost: [
        exceptions.length,
        exceptions.filter((exception) => !isUsualException(exception)).length,
        -usual.reduce((minutes, { from, to }) => minutes + to - from, 0),
      ],
    };
  });
  plans.sort((a, b) => {
    const i = a.cost.findIndex((value, index) => value !== b.cost[index]);
    return i < 0 ? 0 : a.cost[i]! - b.cost[i]!;
  });
  return plans[0]?.plan ?? { centsPerHour: null, exceptions: [] };
}

/**
 * Quanto custa a hora em cada parte da semana, com os dias iguais juntos. Serve para mostrar
 * o resultado a quem cadastra e para achar horário aberto sem preço.
 */
export function weeklyPrices(
  openingHours: readonly OpeningHours[],
  priceRules: readonly PriceRule[],
): DayPrices[] {
  const groups: DayPrices[] = [];
  for (const { weekday, spans } of openDays(openingHours)) {
    const parts = spans
      .flatMap((span) => pricedParts(weekday, [span], ruleAt(priceRules)))
      .map(({ from, to, centsPerHour }) => ({
        start: toTime(from),
        end: toTime(to),
        centsPerHour,
      }));
    const same = groups.find((group) => JSON.stringify(group.parts) === JSON.stringify(parts));
    if (same) same.weekdays.push(weekday);
    else groups.push({ weekdays: [weekday], parts });
  }
  return groups;
}

/** Minutos desde a meia-noite do dia de funcionamento; passa de 24h na madrugada. */
interface Span {
  from: number;
  to: number;
}

interface OpenDay {
  weekday: Weekday;
  /** Em ordem, sem nenhuma vazia. */
  spans: Span[];
  open: number;
  close: number;
  /** Até onde uma exceção deste dia vale. Passa de `close` se o dia seguinte emenda (24 horas). */
  limit: number;
}

interface DayPart extends Span {
  day: OpenDay;
  centsPerHour: number;
}

/** Dias que abrem, de segunda a domingo. */
function openDays(openingHours: readonly OpeningHours[]): OpenDay[] {
  const days = WEEK.flatMap((weekday) => {
    const spans = openingHours
      .filter((range) => range.weekday === weekday)
      .map((range) => {
        const { start, end } = parseRange(range);
        return { from: start, to: end };
      })
      .sort((a, b) => a.from - b.from);
    const [first, last] = [spans[0], spans.at(-1)];
    return first && last ? [{ weekday, spans, open: first.from, close: last.to }] : [];
  });
  return days.map((day) => {
    const next = days.find(({ weekday }) => weekday === (day.weekday + 1) % 7);
    const continues = next && next.open + DAY_MINUTES === day.close;
    return { ...day, limit: continues ? next.close + DAY_MINUTES : day.close };
  });
}

/** Junta os blocos seguidos com o mesmo preço. Entre duas faixas do dia, a pausa não conta. */
function pricedParts(
  weekday: Weekday,
  spans: readonly Span[],
  priceAt: (minuteOfWeek: number) => number | null,
) {
  const parts: (Span & { centsPerHour: number | null })[] = [];
  for (const { from, to } of spans) {
    for (let minute = from; minute < to; minute += BLOCK_MINUTES) {
      const centsPerHour = priceAt(weekday * DAY_MINUTES + minute);
      const last = parts.at(-1);
      if (last && last.centsPerHour === centsPerHour) last.to = minute + BLOCK_MINUTES;
      else parts.push({ from: minute, to: minute + BLOCK_MINUTES, centsPerHour });
    }
  }
  return parts;
}

function ruleAt(priceRules: readonly PriceRule[]) {
  const spans = priceRules.map((rule) => ({ ...weekSpan(rule), price: rule.centsPerHour }));
  return (minute: number) => spans.find((span) => contains(span, minute))?.price ?? null;
}

/**
 * Quando a exceção vale em um dia. Ela acaba quando a quadra fecha: a de quinta à noite não
 * chega à manhã de sexta. Fica vazia (`from >= to`) se a quadra estiver fechada.
 */
function exceptionSpan({ start, end }: PriceException, { open, close, limit }: OpenDay): Span {
  let from = start === null ? open : parseGridTime(start);
  // "0h" de quem abre às 18h e fecha à 1h é a madrugada, depois de aberto.
  if (from < open && from + DAY_MINUTES < close) from += DAY_MINUTES;
  let to = end === null ? close : parseGridTime(end);
  if (end !== null) while (to <= from) to += DAY_MINUTES;
  return { from: Math.max(from, open), to: Math.min(to, limit) };
}

function groupExceptions(parts: readonly DayPart[]): PriceException[] {
  const exceptions: PriceException[] = [];
  // A mais específica primeiro: o sábado que só abre à noite entra na exceção "à noite".
  const isWholeDay = ({ day, from, to }: DayPart) => from === day.open && to === day.close;
  const sorted = [...parts].sort((a, b) => Number(isWholeDay(a)) - Number(isWholeDay(b)));
  for (const { day, from, to, centsPerHour } of sorted) {
    const same = exceptions.find((exception) => {
      const span = exceptionSpan(exception, day);
      return exception.centsPerHour === centsPerHour && span.from === from && span.to === to;
    });
    if (same) {
      same.weekdays.push(day.weekday);
      continue;
    }
    exceptions.push({
      weekdays: [day.weekday],
      start: from === day.open ? null : toTime(from),
      end: to === day.close ? null : toTime(to),
      centsPerHour,
    });
  }
  for (const { weekdays } of exceptions) weekdays.sort((a, b) => position(a) - position(b));
  return exceptions;
}

/** Dia inteiro (fim de semana) ou da noite até fechar: o que quase toda quadra cobra à parte. */
const isUsualException = ({ start, end }: PriceException) =>
  end === null && (start === null || start >= "17:00");

const position = (weekday: Weekday) => WEEK.indexOf(weekday);

const byWeekday = (a: WeeklyRange, b: WeeklyRange) =>
  position(a.weekday) - position(b.weekday) || a.start.localeCompare(b.start);

/** A faixa em minutos da semana, contados do começo do domingo. */
function weekSpan(range: WeeklyRange): Span {
  const { start, end } = parseRange(range);
  return { from: range.weekday * DAY_MINUTES + start, to: range.weekday * DAY_MINUTES + end };
}

/** A madrugada de sábado para domingo passa do fim da semana e continua no começo dela. */
const contains = ({ from, to }: Span, minute: number) =>
  [minute - WEEK_MINUTES, minute, minute + WEEK_MINUTES].some((at) => from <= at && at < to);

/** O que começa depois da meia-noite vira faixa do dia seguinte. */
function toRange(weekday: Weekday, from: number, to: number): WeeklyRange {
  const day = from < DAY_MINUTES ? weekday : (((weekday + 1) % 7) as Weekday);
  return { weekday: day, start: toTime(from), end: toTime(to) };
}

function toTime(minutes: number): string {
  const [hour, minute] = [Math.floor(minutes / 60) % 24, minutes % 60];
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}
