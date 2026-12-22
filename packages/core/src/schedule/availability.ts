import { assertDuration, assertStart, BLOCK_MS } from "./blocks";
import { check, refuse, ScheduleError } from "./errors";
import type { ScheduleCheck } from "./errors";
import {
  assertIntervals,
  mergeIntervals,
  overlaps,
  rangesDuring,
  rangesOnDates,
} from "./ranges";
import {
  addDays,
  assertInstant,
  DEFAULT_TIME_ZONE,
  MINUTE_MS,
  utcToLocal,
} from "./time";
import type { Interval, LocalDateTime, OpeningHours } from "./types";

/** O que `availableStarts` e `canBook` precisam saber sobre a quadra. */
export interface AvailabilityContext {
  openingHours: readonly OpeningHours[];
  /**
   * O que já ocupa a quadra. Reserva que atravessa a meia-noite também conta: para
   * `availableStarts`, busque de `localDayInterval(date).startsAt` até
   * `localDayInterval(addDays(date, 2)).endsAt`.
   */
  busy: readonly Interval[];
  durationMinutes: number;
  /** Agora, em milissegundos UTC. Quem chama informa; o core não lê o relógio. */
  now: number;
  /** Antecedência mínima em minutos. Padrão: 0. */
  minLeadMinutes?: number;
  /** Fuso da quadra. Padrão: "America/Sao_Paulo". */
  timeZone?: string;
}

/** Início livre. `date` e `time` são locais, prontos para a tela. */
export interface AvailableStart extends Interval, LocalDateTime {}

/**
 * Inícios livres de um dia, de 30 em 30 minutos, em ordem.
 *
 * `date` é o dia de **funcionamento**: com sexta 18:00–01:00, a sexta inclui o
 * início das 00:00 e o das 00:30, que no calendário já são sábado. É como o cliente
 * pensa ("sexta à noite"), e evita que ele abra o sábado e reserve a madrugada
 * errada. Se `start.date !== date`, mostre na tela que é madrugada do dia seguinte.
 *
 * A reserva pode atravessar faixas coladas (até 12:00 e a partir das 12:00). Dia
 * fechado devolve lista vazia. Cadastro ou parâmetro inválido lança `ScheduleError`.
 */
export function availableStarts(
  input: AvailabilityContext & { date: string },
): AvailableStart[] {
  const { openingHours, date, durationMinutes, timeZone = DEFAULT_TIME_ZONE } = input;
  assertDuration(durationMinutes);
  const earliest = earliestStart(input);
  assertIntervals(input.busy);

  // Faixa de hoje pode acabar amanhã, e a reserva, por ter até 24h, depois de amanhã.
  const dated = rangesOnDates(openingHours, date, addDays(date, 2), timeZone);
  const open = mergeIntervals(dated);
  const today = mergeIntervals(rangesOnDates(openingHours, date, date, timeZone));

  const result: AvailableStart[] = [];
  for (const range of today) {
    // Em fuso quebrado (ex.: +05:45), sobe para a grade de blocos, que é em UTC.
    const first = Math.ceil(range.startsAt / BLOCK_MS) * BLOCK_MS;
    for (let startsAt = first; startsAt < range.endsAt; startsAt += BLOCK_MS) {
      const booking = { startsAt, endsAt: startsAt + durationMinutes * MINUTE_MS };
      if (startsAt < earliest || !fits(booking, open)) continue;
      if (input.busy.some((interval) => overlaps(booking, interval))) continue;
      result.push({ ...booking, ...utcToLocal(startsAt, timeZone) });
    }
  }
  return result;
}

/**
 * Diz se uma reserva específica pode entrar, e por que não. É a checagem do servidor
 * ao receber um pedido: usa as mesmas regras de `availableStarts`, mas parte do
 * instante escolhido, sem precisar da data.
 *
 * Não substitui a chave única do banco, que decide a disputa entre dois pedidos
 * simultâneos. Cadastro inválido (funcionamento, ocupação, fuso) lança `ScheduleError`.
 */
export function canBook(input: AvailabilityContext & { startsAt: number }): ScheduleCheck {
  const { startsAt, durationMinutes, timeZone = DEFAULT_TIME_ZONE } = input;
  const valid = check(() => {
    assertStart(startsAt);
    assertDuration(durationMinutes);
  });
  if (!valid.ok) return valid;
  const earliest = earliestStart(input);
  assertIntervals(input.busy);

  if (startsAt < input.now) return refuse("horario-passado");
  if (startsAt < earliest) return refuse("antecedencia-insuficiente");

  const booking = { startsAt, endsAt: startsAt + durationMinutes * MINUTE_MS };
  const open = mergeIntervals(rangesDuring(input.openingHours, booking, timeZone));
  if (!fits(booking, open)) return refuse("fora-do-funcionamento");
  if (input.busy.some((interval) => overlaps(booking, interval))) {
    return refuse("horario-ocupado");
  }
  return { ok: true };
}

function fits(booking: Interval, open: readonly Interval[]): boolean {
  return open.some((o) => o.startsAt <= booking.startsAt && booking.endsAt <= o.endsAt);
}

function earliestStart({ now, minLeadMinutes = 0 }: AvailabilityContext): number {
  assertInstant(now);
  if (!Number.isFinite(minLeadMinutes) || minLeadMinutes < 0) {
    throw new ScheduleError("antecedencia-invalida");
  }
  return now + minLeadMinutes * MINUTE_MS;
}
