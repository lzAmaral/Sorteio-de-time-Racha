import { formatDate, formatTime, utcToLocal } from "@racha/core";

/** Dia com o ano, porque a renovação pode cair no próximo: "22/03/2027". */
export const formatDay = (instant: number) =>
  utcToLocal(instant).date.split("-").reverse().join("/");

/** Prazo do Pix: "16h32" ou, se já é outro dia, "0h15 de qua., 23/12". */
export function formatDeadline(instant: number, now: number): string {
  const { date, time } = utcToLocal(instant);
  return formatTime(time) + (date === utcToLocal(now).date ? "" : ` de ${formatDate(date)}`);
}

/** "hoje", "amanhã", "em 5 dias". */
export const formatDaysLeft = (days: number) =>
  days === 0 ? "hoje" : days === 1 ? "amanhã" : `em ${days}\u00a0dias`;
