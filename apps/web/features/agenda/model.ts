import type { Arena, Booking, Court } from "@racha/contracts";
import {
  addDays,
  courtDay,
  formatDate,
  formatDay,
  formatTimeRange,
  isRequestExpired,
  localDayInterval,
  occupiesCourt,
  operatingDateOf,
  summarizePeriods,
  utcToLocal,
} from "@racha/core";
import type { CourtDay, PeriodSummary } from "@racha/core";
import type { Release } from "./releases";

/** Uma quadra em um dia da agenda. */
export interface Column extends CourtDay {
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

/** As quadras em um dia. `bookings` já passou por `statusNow`. */
export function columnsOf(arena: Arena, bookings: readonly Booking[], date: string): Column[] {
  return arena.courts.map((court) => {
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
  });
}

export interface DaySummary {
  date: string;
  periods: PeriodSummary[];
  /** Reservas e pedidos do dia. */
  count: number;
  isClosed: boolean;
}

export function summaryOf(arena: Arena, bookings: readonly Booking[], date: string, now: number): DaySummary {
  const columns = columnsOf(arena, bookings, date);
  return {
    date,
    periods: summarizePeriods(columns, { date, now }),
    count: new Set(columns.flatMap(({ bookings }) => bookings.map(({ id }) => id))).size,
    isClosed: columns.every(({ open }) => open.length === 0),
  };
}

/** Recusadas, canceladas e vencidas do dia: não seguram horário, mas o dono pode procurar. */
export const releasedOn = (arena: Arena, bookings: readonly Booking[], date: string) =>
  bookings.filter(
    (booking) =>
      !occupiesCourt(booking.status) &&
      arena.courts.some(({ id }) => id === booking.courtId) &&
      dateOf(arena, booking) === date,
  );

/**
 * Quando é a reserva, para ler. Na madrugada, o dia é o da noite em que a quadra abriu, e
 * `note` diz que no calendário já é o seguinte.
 */
export function whenOf(
  arena: Arena,
  booking: Pick<Booking, "courtId" | "startsAt" | "endsAt">,
  today: string,
): { day: string; hours: string; note?: string } {
  const date = dateOf(arena, booking);
  const calendar = utcToLocal(booking.startsAt).date;
  return {
    day: formatDay(date, today),
    hours: formatTimeRange(booking),
    ...(calendar !== date && { note: `madrugada de ${formatDate(calendar)}` }),
  };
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

export const startOfDay = (date: string) => localDayInterval(date).startsAt;

export const daysFrom = (first: string, count: number) =>
  Array.from({ length: count }, (_, i) => addDays(first, i));
