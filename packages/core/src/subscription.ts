import {
  boundaryToUtc,
  DEFAULT_TIME_ZONE,
  MINUTE_MS,
  parseTime,
  utcToLocal,
} from "./schedule/time";
import type { Interval } from "./schedule/types";

export interface PaidPeriodInput {
  /** Quando o pagamento foi confirmado, em milissegundos UTC. */
  paidAt: number;
  /** Fim do último período da quadra, ou `null` se nunca houve um. */
  paidUntil: number | null;
  /** Meses comprados. */
  months: number;
}

/**
 * Período que um pagamento da mensalidade libera. Renovar antes do fim soma ao prazo;
 * depois de vencer, ou na primeira compra, começa no pagamento.
 *
 * O mês é o do calendário no horário de Brasília: termina no mesmo dia e hora, ou no último
 * dia se o mês for mais curto (31/01 + 1 mês = 28/02).
 */
export function paidPeriod({ paidAt, paidUntil, months }: PaidPeriodInput): Interval {
  const startsAt = Math.max(paidAt, paidUntil ?? 0);
  return { startsAt, endsAt: addMonths(startsAt, months) };
}

function addMonths(instant: number, months: number): number {
  const { date, time } = utcToLocal(instant);
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  // Dia 0 do mês seguinte é o último dia do mês de destino.
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  const target = new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay)));
  // `boundaryToUtc` nunca falha: se o horário de verão voltar, a compra continua liberada.
  const end = boundaryToUtc(
    target.toISOString().slice(0, 10),
    parseTime(time),
    DEFAULT_TIME_ZONE,
  );
  // A hora local vem sem segundos.
  return end + (instant % MINUTE_MS);
}
