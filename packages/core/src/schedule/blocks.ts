import { ScheduleError } from "./errors";
import { assertInstant, DAY_MINUTES, MINUTE_MS } from "./time";

/** Tamanho do bloco da agenda: toda reserva ocupa blocos inteiros de 30 minutos. */
export const BLOCK_MINUTES = 30;

export const BLOCK_MS = BLOCK_MINUTES * MINUTE_MS;

/**
 * Inícios UTC dos blocos que a reserva ocupa, em ordem. Cada um vira uma linha em
 * `booking_slots`, com chave única `(quadra, início)`.
 *
 * O início precisa cair em hora cheia ou meia hora: 19:00 e 19:15 gerariam blocos
 * diferentes, e a chave única deixaria as duas reservas passarem. Fora disso lança
 * `fora-da-grade`; duração errada lança `duracao-invalida`.
 */
export function bookingBlocks(startsAt: number, durationMinutes: number): number[] {
  assertStart(startsAt);
  assertDuration(durationMinutes);
  return Array.from(
    { length: durationMinutes / BLOCK_MINUTES },
    (_, i) => startsAt + i * BLOCK_MS,
  );
}

export function assertStart(startsAt: number): void {
  assertInstant(startsAt);
  if (startsAt % BLOCK_MS !== 0) throw new ScheduleError("fora-da-grade");
}

/** O teto de 24 horas evita que um pedido absurdo gere blocos sem fim. */
export function assertDuration(durationMinutes: number): void {
  if (
    !Number.isInteger(durationMinutes) ||
    durationMinutes <= 0 ||
    durationMinutes > DAY_MINUTES ||
    durationMinutes % BLOCK_MINUTES !== 0
  ) {
    throw new ScheduleError("duracao-invalida");
  }
}
