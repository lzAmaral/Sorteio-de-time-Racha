import type { CourtDay } from "./day";
import { mergeIntervals } from "./ranges";
import type { BookingStatus } from "./status";
import type { Interval } from "./types";

/*
 * O dia de uma quadra em linhas, como o dono vê. Difere do dia do cliente (`dayRows`): cada
 * reserva é uma linha, com nome, e aparece mesmo fora do funcionamento.
 */

/** `livre` é um pedaço de `CourtDay.free`; `fechado` é a pausa entre uma parte do dia e outra. */
export type AgendaRow<Booking extends Interval> =
  | (Interval & { kind: "livre" | "fechado" })
  | (Interval & { kind: "reserva"; booking: Booking });

/** Junta reservas, livres e pausas, em ordem. `bookings` só tem o que ocupa a quadra. */
export function agendaRows<Booking extends Interval>({
  open,
  free,
  bookings,
}: CourtDay & { bookings: readonly Booking[] }): AgendaRow<Booking>[] {
  const used = mergeIntervals([...open, ...bookings].sort(byStart));
  return [
    ...free.map((slot) => ({ ...slot, kind: "livre" as const })),
    ...bookings.map((booking) => ({
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      kind: "reserva" as const,
      booking,
    })),
    ...used.slice(1).map(({ startsAt }, i) => ({
      startsAt: used[i]!.endsAt,
      endsAt: startsAt,
      kind: "fechado" as const,
    })),
  ].sort(byStart);
}

/**
 * Separa as reservas que já acabaram do que ainda vale. Horário livre e pausa que passaram
 * somem: não há o que fazer com eles.
 */
export function splitPast<Booking extends Interval>(
  rows: readonly AgendaRow<Booking>[],
  now: number,
): { past: Booking[]; rows: AgendaRow<Booking>[] } {
  return {
    past: rows.flatMap((row) => (row.kind === "reserva" && row.endsAt <= now ? [row.booking] : [])),
    rows: rows.filter(({ endsAt }) => endsAt > now),
  };
}

/** Um trecho do dia no resumo da semana. */
export interface AgendaSpan extends Interval {
  kind: "livre" | "ocupado" | "pedido" | "fechado";
}

/**
 * O dia desenhado em uma faixa: trechos seguidos do mesmo tipo viram um só. O livre que já
 * começou conta como ocupado, porque ninguém mais reserva.
 */
export function agendaSpans<Booking extends Interval & { status: BookingStatus }>(
  rows: readonly AgendaRow<Booking>[],
  now: number,
): AgendaSpan[] {
  const spans: AgendaSpan[] = [];
  for (const row of rows) {
    const kind = spanKind(row, now);
    const last = spans.at(-1);
    if (last?.kind === kind && row.startsAt <= last.endsAt) {
      last.endsAt = Math.max(last.endsAt, row.endsAt);
    } else {
      spans.push({ startsAt: row.startsAt, endsAt: row.endsAt, kind });
    }
  }
  return spans;
}

function spanKind(
  row: AgendaRow<Interval & { status: BookingStatus }>,
  now: number,
): AgendaSpan["kind"] {
  if (row.kind === "reserva") return row.booking.status === "solicitada" ? "pedido" : "ocupado";
  return row.kind === "livre" && row.startsAt < now ? "ocupado" : row.kind;
}

const byStart = (a: Interval, b: Interval) => a.startsAt - b.startsAt;
