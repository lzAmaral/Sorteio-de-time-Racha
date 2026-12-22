/** Dia da semana, como em `Date.getUTCDay()`: 0 = domingo … 6 = sábado. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/**
 * Faixa que se repete toda semana, no horário local da quadra.
 *
 * - `start` e `end` são "HH:MM", sempre em hora cheia ou meia hora.
 * - `end` menor que `start` passa da meia-noite: sexta 18:00–01:00 termina no sábado.
 * - `end` "00:00" é o fim do próprio dia, então 00:00–00:00 é o dia inteiro.
 * - `start` igual a `end` em qualquer outro horário é recusado (parece erro de digitação).
 */
export interface WeeklyRange {
  weekday: Weekday;
  start: string;
  end: string;
}

/** Uma faixa de funcionamento. Um dia pode ter várias; dia sem faixa está fechado. */
export type OpeningHours = WeeklyRange;

/** Preço de uma faixa, em centavos por hora (inteiro maior que zero). */
export interface PriceRule extends WeeklyRange {
  centsPerHour: number;
}

/**
 * Intervalo em UTC, em milissegundos (`Date.now()`, `date.getTime()`).
 * O fim não faz parte: 19h–20h e 20h–21h não conflitam.
 */
export interface Interval {
  startsAt: number;
  endsAt: number;
}

/** Data e hora no relógio da quadra: "AAAA-MM-DD" e "HH:MM". */
export interface LocalDateTime {
  date: string;
  time: string;
}
