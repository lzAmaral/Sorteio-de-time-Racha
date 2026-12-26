import { addDays, formatDate, formatDay, formatLongDate, formatTime, utcToLocal } from "@racha/core";

/** "hoje", "amanhã" ou "qua., 23/12". */
export const dayLabel = (date: string, now = Date.now()) => formatDay(date, utcToLocal(now).date);

/** "Hoje, terça, 22 de dezembro": o dia por extenso, para conferir. */
export const fullDayLabel = (instant: number, now = Date.now()) =>
  writtenDay(instant, formatLongDate, now);

/** "Hoje, ter., 22/12". */
export const shortDayLabel = (instant: number, now = Date.now()) =>
  writtenDay(instant, formatDate, now);

function writtenDay(instant: number, write: (date: string) => string, now: number): string {
  const { date } = utcToLocal(instant);
  const day = dayLabel(date, now);
  const label = day === "hoje" || day === "amanhã" ? `${day}, ${write(date)}` : write(date);
  return label[0]!.toUpperCase() + label.slice(1);
}

/** Um prazo: "19h43", "amanhã, 8h10" ou "qui., 24/12, 8h10". */
export function deadlineLabel(instant: number, now = Date.now()): string {
  const { date, time } = utcToLocal(instant);
  const day = dayLabel(date, now);
  return day === "hoje" ? formatTime(time) : `${day}, ${formatTime(time)}`;
}

/** Até esta hora, quem reserva ainda pensa na noite anterior. */
const DAWN_ENDS = "06:00";

/**
 * "madrugada de quarta para quinta", ou nulo fora dela. Quem escolhe "quarta à noite, 0h30"
 * joga na quinta do calendário, e chegar um dia depois é o erro a evitar.
 */
export function dawnLabel(startsAt: number): string | null {
  const { date, time } = utcToLocal(startsAt);
  if (time >= DAWN_ENDS) return null;
  const weekday = (day: string) => formatLongDate(day).split(",")[0]!;
  return `madrugada de ${weekday(addDays(date, -1))} para ${weekday(date)}`;
}
