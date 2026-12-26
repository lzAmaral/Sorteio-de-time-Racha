import type { Arena, Booking, Court } from "@racha/contracts";
import {
  addDays,
  agendaRows,
  agendaSpans,
  bookingPriceCents,
  courtDay,
  formatDate,
  formatDay,
  formatTimeRange,
  isRequestExpired,
  occupiesCourt,
  operatingDateOf,
  ScheduleError,
  summarizePeriods,
  utcToLocal,
} from "@racha/core";
import type { AgendaSpan, CourtDay, DayPeriod, PeriodSummary } from "@racha/core";
import type { Release } from "./releases";

/** Uma quadra em um dia da agenda. */
export interface CourtAgenda extends CourtDay {
  court: Court;
  /** O que ocupa a quadra nesse dia, em ordem. */
  bookings: Booking[];
}

/** O dia da agenda. À 0h20, com a quadra ainda aberta, hoje é a noite que não acabou. */
export function todayOf(courts: readonly Court[], now: number): string {
  const dates = courts.map(({ openingHours }) => operatingDateOf({ openingHours, startsAt: now }));
  return dates.sort()[0] ?? utcToLocal(now).date;
}

/**
 * A reserva como ela está agora: o prazo pode ter acabado depois da última busca, e a que o
 * dono acabou de recusar aparece recusada enquanto ainda dá para desfazer.
 */
export function statusNow(booking: Booking, now: number, releases: readonly Release[]): Booking {
  if (isRequestExpired(booking, now)) return { ...booking, status: "expirada" };
  const release = releases.find(({ bookingId }) => bookingId === booking.id);
  return release && release.state !== "failed" && occupiesCourt(booking.status)
    ? { ...booking, status: release.to }
    : booking;
}

export const openingHoursOf = (arena: Arena, courtId: string) =>
  arena.courts.find(({ id }) => id === courtId)?.openingHours ?? [];

export const courtName = (arena: Arena, courtId: string) =>
  arena.courts.find(({ id }) => id === courtId)?.name ?? "Quadra removida";

export const dateOf = (arena: Arena, { courtId, startsAt }: Pick<Booking, "courtId" | "startsAt">) =>
  operatingDateOf({ openingHours: openingHoursOf(arena, courtId), startsAt });

/** Uma quadra em um dia. `bookings` já passou por `statusNow`. */
export function courtAgenda(court: Court, bookings: readonly Booking[], date: string): CourtAgenda {
  const { openingHours } = court;
  const busy = bookings.filter(
    ({ courtId, status }) => courtId === court.id && occupiesCourt(status),
  );
  const day = courtDay({ openingHours, busy, date });
  return {
    court,
    ...day,
    bookings: busy.filter(
      (booking) =>
        operatingDateOf({ openingHours, startsAt: booking.startsAt }) === date ||
        // Começou na véspera e entrou neste dia, em quadra que não fecha.
        day.open.some(
          ({ startsAt, endsAt }) => booking.startsAt < endsAt && startsAt < booking.endsAt,
        ),
    ),
  };
}

export interface DaySummary {
  date: string;
  periods: PeriodSummary[];
  /** O dia em uma faixa. */
  spans: AgendaSpan[];
  /** Confirmadas e concluídas. */
  booked: number;
  requested: number;
  isClosed: boolean;
  /** Já abriu: parte do que não está livre só passou da hora. */
  hasStarted: boolean;
}

export function summaryOf(day: CourtAgenda, date: string, now: number): DaySummary {
  const requested = day.bookings.filter(({ status }) => status === "solicitada").length;
  return {
    date,
    periods: summarizePeriods([day], { date, now }),
    spans: agendaSpans(agendaRows(day), now),
    booked: day.bookings.length - requested,
    requested,
    isClosed: day.open.length === 0,
    hasStarted: day.open.some(({ startsAt }) => startsAt < now),
  };
}

/** "4 reservas · 1 pedido". */
export const countText = ({ booked, requested }: Pick<DaySummary, "booked" | "requested">) =>
  [
    booked > 0 && (booked === 1 ? "1 reserva" : `${booked} reservas`),
    requested > 0 && (requested === 1 ? "1 pedido" : `${requested} pedidos`),
  ]
    .filter(Boolean)
    .join(" · ") || "sem reserva";

const PERIOD_NAME: Record<DayPeriod, string> = {
  manha: "de manhã",
  tarde: "à tarde",
  noite: "à noite",
};

/** "3 livres à tarde, 2 à noite". Nulo em dia fechado ou que já acabou. */
export function freeText({ periods, hasStarted }: DaySummary): string | null {
  if (periods.length === 0) return null;
  return (
    periods
      .filter(({ free }) => free > 0)
      .map(({ free, period }, i) =>
        [free, i === 0 && (free === 1 ? "livre" : "livres"), PERIOD_NAME[period]]
          .filter(Boolean)
          .join(" "),
      )
      .join(", ") || (hasStarted ? "Nada mais livre" : "Lotada")
  );
}

export const countFree = ({ periods }: DaySummary) =>
  periods.reduce((total, { free }) => total + free, 0);

/** Reserva sem pagamento marcado. O pedido ainda não deve nada. */
export const isUnpaid = ({ paidAt, status }: Booking) => paidAt === null && status !== "solicitada";

/** Pela tabela da quadra, ou nulo se algum trecho não tem preço. */
export function tablePriceCents(
  { priceRules }: Pick<Court, "priceRules">,
  startsAt: number,
  durationMinutes: number,
): number | null {
  try {
    return bookingPriceCents({ priceRules, startsAt, durationMinutes });
  } catch (error) {
    if (error instanceof ScheduleError) return null;
    throw error;
  }
}

/** Recusadas, canceladas e vencidas do dia: não seguram horário, mas o dono pode procurar. */
export const releasedOn = ({ id, openingHours }: Court, bookings: readonly Booking[], date: string) =>
  bookings.filter(
    ({ courtId, status, startsAt }) =>
      courtId === id && !occupiesCourt(status) && operatingDateOf({ openingHours, startsAt }) === date,
  );

/**
 * Quando é a reserva, para ler. Na madrugada, o dia é o da noite em que a quadra abriu, e
 * `note` diz que no calendário já é o seguinte.
 */
export function whenOf(
  arena: Arena,
  booking: Pick<Booking, "courtId" | "startsAt" | "endsAt">,
  today: string,
): { date: string; day: string; hours: string; note?: string } {
  const date = dateOf(arena, booking);
  const calendar = utcToLocal(booking.startsAt).date;
  return {
    date,
    day: formatDay(date, today),
    hours: formatTimeRange(booking),
    ...(calendar !== date && { note: `madrugada de ${formatDate(calendar)}` }),
  };
}

/** O dia por extenso: "Hoje, sex., 25/12", "Sáb., 26/12". */
export function longDay(date: string, today: string): string {
  const day = formatDay(date, today);
  return capitalized(day === formatDate(date) ? day : `${day}, ${formatDate(date)}`);
}

/** Quanto falta para o pedido vencer: "12 min", "1h20", "2 dias". */
export function timeLeft(expiresAt: number, now: number): string {
  const minutes = Math.max(1, Math.ceil((expiresAt - now) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) {
    const rest = minutes % 60;
    return `${Math.floor(minutes / 60)}h${rest ? String(rest).padStart(2, "0") : ""}`;
  }
  const days = Math.floor(minutes / (24 * 60));
  return days === 1 ? "1 dia" : `${days} dias`;
}

export const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const daysFrom = (first: string, count: number) =>
  Array.from({ length: count }, (_, i) => addDays(first, i));
