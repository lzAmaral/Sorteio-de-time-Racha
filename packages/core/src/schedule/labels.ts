import { addDays, utcToLocal, weekdayOf } from "./time";
import type { Interval, Weekday } from "./types";

const SHORT = ["dom.", "seg.", "ter.", "qua.", "qui.", "sex.", "sáb."] as const;
const LONG = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"] as const;

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

/** De segunda a domingo, para "sáb. e dom." saírem juntos. */
const WEEK: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 0];

/** "18:00" → "18h", "19:30" → "19h30". */
export function formatTime(time: string): string {
  const [hour, minute] = time.split(":");
  return `${Number(hour)}h${minute === "00" ? "" : minute}`;
}

/** Até que horas fica aberta: "até as 23h", "até a 1h", "até a meia-noite". */
export function formatClosing(time: string): string {
  if (time === "00:00") return "até a meia-noite";
  return `até ${Number(time.split(":")[0]) === 1 ? "a" : "as"} ${formatTime(time)}`;
}

/** "2026-12-23" → "qua., 23/12". */
export function formatDate(date: string): string {
  const [, month, day] = date.split("-");
  return `${SHORT[weekdayOf(date)]}, ${day}/${month}`;
}

/** O mesmo, com "hoje" e "amanhã" no lugar da data: "hoje", "qua., 23/12". */
export function formatDay(date: string, today: string): string {
  if (date === today) return "hoje";
  return date === addDays(today, 1) ? "amanhã" : formatDate(date);
}

/** De um horário a outro: "18:00" e "23:00" → "18h às 23h". A 0h e a 1h pedem "à". */
export function formatHours(start: string, end: string): string {
  return `${formatTime(start)} ${Number(end.split(":")[0]) < 2 ? "à" : "às"} ${formatTime(end)}`;
}

/** Do início ao fim, no relógio da quadra: "19h às 20h30", "23h à 1h". */
export function formatTimeRange({ startsAt, endsAt }: Interval, timeZone?: string): string {
  return formatHours(utcToLocal(startsAt, timeZone).time, utcToLocal(endsAt, timeZone).time);
}

/** "toda quarta", "todo sábado". */
export function formatWeekly(weekday: Weekday): string {
  return `${weekday === 0 || weekday === 6 ? "todo" : "toda"} ${LONG[weekday]}`;
}

/** "2026-12-23" → "quarta, 23 de dezembro". Para conferir o dia antes de reservar. */
export function formatLongDate(date: string): string {
  const [, month, day] = date.split("-");
  return `${LONG[weekdayOf(date)]}, ${Number(day)} de ${MONTHS[Number(month) - 1]}`;
}

/**
 * Dias da semana como se fala: "todos os dias", "seg. a sex.", "sáb. e dom.", "sábado". De
 * três dias seguidos em diante vira intervalo.
 */
export function formatWeekdays(weekdays: readonly Weekday[]): string {
  const days = WEEK.filter((weekday) => weekdays.includes(weekday));
  if (days.length === 7) return "todos os dias";
  if (days.length === 1) return LONG[days[0]!];

  const runs: Weekday[][] = [];
  for (const day of days) {
    const run = runs.at(-1);
    if (run && WEEK.indexOf(day) === WEEK.indexOf(run.at(-1)!) + 1) run.push(day);
    else runs.push([day]);
  }
  const names = runs.flatMap((run) =>
    run.length >= 3
      ? [`${SHORT[run[0]!]} a ${SHORT[run.at(-1)!]}`]
      : run.map((day) => SHORT[day]),
  );
  const last = names.pop() ?? "";
  return names.length > 0 ? `${names.join(", ")} e ${last}` : last;
}
