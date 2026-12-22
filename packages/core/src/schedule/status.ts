import { refuse, ScheduleError } from "./errors";
import type { ScheduleCheck } from "./errors";
import { assertInstant } from "./time";

/** Todos os estados de uma reserva. Serve de fonte para o schema e para o banco. */
export const BOOKING_STATUSES = [
  "solicitada",
  "confirmada",
  "concluida",
  "recusada",
  "cancelada",
  "expirada",
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

const NEXT: Record<BookingStatus, readonly BookingStatus[]> = {
  solicitada: ["confirmada", "recusada", "cancelada", "expirada"],
  confirmada: ["concluida", "cancelada"],
  concluida: [],
  recusada: [],
  cancelada: [],
  expirada: [],
};

const OCCUPYING: readonly BookingStatus[] = ["solicitada", "confirmada", "concluida"];

/**
 * Diz se a reserva pode ir de um estado ao outro, sem lançar erro. Repetir o mesmo
 * estado também é recusado. Antes de confirmar uma `solicitada`, confira
 * `isRequestExpired`: aqui só se olha o estado, não o prazo.
 */
export function canTransitionBooking(from: BookingStatus, to: BookingStatus): ScheduleCheck {
  return NEXT[from].includes(to) ? { ok: true } : refuse("transicao-invalida");
}

/** Devolve o novo estado, ou lança `ScheduleError` com `transicao-invalida`. */
export function transitionBooking(from: BookingStatus, to: BookingStatus): BookingStatus {
  const check = canTransitionBooking(from, to);
  if (!check.ok) throw new ScheduleError(check.code, check.message);
  return to;
}

/**
 * Se o estado segura o horário. `recusada`, `cancelada` e `expirada` liberam os
 * blocos; `concluida` mantém, porque o jogo aconteceu.
 */
export function occupiesCourt(status: BookingStatus): boolean {
  return OCCUPYING.includes(status);
}

/**
 * Se o pedido já venceu em `now` e deve passar para `expirada`. O prazo termina no
 * próprio `expiresAt`. Só `solicitada` vence; `expiresAt` nulo é pedido sem prazo.
 */
export function isRequestExpired(
  booking: { status: BookingStatus; expiresAt: number | null },
  now: number,
): boolean {
  assertInstant(now);
  if (booking.status !== "solicitada" || booking.expiresAt === null) return false;
  assertInstant(booking.expiresAt);
  return now >= booking.expiresAt;
}
