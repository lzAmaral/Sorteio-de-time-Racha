import { assertDuration, assertStart } from "./blocks";
import { ScheduleError } from "./errors";
import { assertPrice, rangesDuring, rangesOnDates } from "./ranges";
import { addDays, DEFAULT_TIME_ZONE, MINUTE_MS } from "./time";
import type { OpeningHours, PriceRule } from "./types";

/**
 * Preço total da reserva, em centavos inteiros.
 *
 * Reserva que cruza faixas soma cada parte pelo tempo que passa nela. O
 * arredondamento acontece uma vez só, no fim, e meio centavo sobe.
 *
 * Nunca assume zero: trecho sem preço lança `ScheduleError` com `faixa-sem-preco`,
 * e trecho com dois preços lança `faixas-sobrepostas`. O funcionamento não é
 * conferido aqui; para isso existe `canBook`.
 */
export function bookingPriceCents(input: {
  priceRules: readonly PriceRule[];
  startsAt: number;
  durationMinutes: number;
  /** Fuso da quadra. Padrão: "America/Sao_Paulo". */
  timeZone?: string;
}): number {
  const { priceRules, startsAt, durationMinutes, timeZone = DEFAULT_TIME_ZONE } = input;
  assertStart(startsAt);
  assertDuration(durationMinutes);
  priceRules.forEach(assertPrice);

  const endsAt = startsAt + durationMinutes * MINUTE_MS;
  // Soma em centavos × minutos, que é inteiro; só a divisão final arredonda.
  let centMinutes = 0;
  let pricedUntil = startsAt;
  for (const part of rangesDuring(priceRules, { startsAt, endsAt }, timeZone)) {
    const from = Math.max(part.startsAt, startsAt);
    const to = Math.min(part.endsAt, endsAt);
    if (from >= to) continue;
    if (from > pricedUntil) throw new ScheduleError("faixa-sem-preco");
    if (from < pricedUntil) throw new ScheduleError("faixas-sobrepostas");
    centMinutes += part.range.centsPerHour * ((to - from) / MINUTE_MS);
    pricedUntil = to;
  }
  if (pricedUntil < endsAt) throw new ScheduleError("faixa-sem-preco");
  return Math.round(centMinutes / 60);
}

/**
 * Faixas de funcionamento com algum trecho sem preço, em que `bookingPriceCents` lançaria
 * `faixa-sem-preco`. Lista vazia: tudo o que a quadra abre pode ser cobrado.
 */
export function unpricedOpeningHours(
  openingHours: readonly OpeningHours[],
  priceRules: readonly PriceRule[],
): OpeningHours[] {
  // Uma semana qualquer, de domingo a sábado, em UTC: sem horário de verão no caminho.
  const sunday = "2026-01-04";
  return rangesOnDates(openingHours, sunday, addDays(sunday, 6), "UTC")
    .filter(({ startsAt, endsAt }) => {
      const durationMinutes = (endsAt - startsAt) / MINUTE_MS;
      try {
        bookingPriceCents({ priceRules, startsAt, durationMinutes, timeZone: "UTC" });
        return false;
      } catch (error) {
        if (error instanceof ScheduleError && error.code === "faixa-sem-preco") return true;
        throw error;
      }
    })
    .map(({ range }) => range);
}
