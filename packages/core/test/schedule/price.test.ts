import { describe, expect, it } from "vitest";
import { bookingPriceCents, checkPriceRules, unpricedOpeningHours } from "../../src/schedule";
import type { PriceRule, Weekday } from "../../src/schedule";
import { at, expectCode } from "./helpers";

function rule(weekday: Weekday, start: string, end: string, centsPerHour: number): PriceRule {
  return { weekday, start, end, centsPerHour };
}

function price(priceRules: PriceRule[], start: string, durationMinutes: number, tz?: string) {
  return bookingPriceCents({
    priceRules,
    startsAt: at(start, tz),
    durationMinutes,
    timeZone: tz,
  });
}

describe("bookingPriceCents", () => {
  // Sexta: R$ 100/h até 18h, R$ 150/h até 01:00. Sábado: R$ 200/h a partir da 01:00.
  const rules = [
    rule(5, "18:00", "01:00", 15_000),
    rule(5, "08:00", "18:00", 10_000),
    rule(6, "01:00", "12:00", 20_000),
  ];

  it("cobra a hora cheia e a fração", () => {
    expect(price(rules, "2026-12-25 10:00", 60)).toBe(10_000);
    expect(price(rules, "2026-12-25 10:00", 90)).toBe(15_000);
  });

  it("soma cada parte quando cruza faixas", () => {
    expect(price(rules, "2026-12-25 17:00", 90)).toBe(10_000 + 7_500);
    expect(price(rules, "2026-12-26 00:30", 60)).toBe(7_500 + 10_000);
  });

  it("encostar na faixa seguinte não cobra o preço dela", () => {
    expect(price(rules, "2026-12-25 17:00", 60)).toBe(10_000);
    expect(price(rules, "2026-12-25 18:00", 60)).toBe(15_000);
  });

  it("depois da meia-noite vale o preço da noite que começou na véspera", () => {
    expect(price(rules, "2026-12-25 23:30", 60)).toBe(15_000);
    expect(price(rules, "2026-12-26 00:00", 60)).toBe(15_000);
  });

  it("arredonda uma vez só, no fim", () => {
    const odd = [rule(5, "10:00", "11:00", 9_999), rule(5, "11:00", "12:00", 9_999)];
    // Meia hora de cada: 4999,5 + 4999,5 = 9999. Arredondar por parte daria 10000.
    expect(price(odd, "2026-12-25 10:30", 60)).toBe(9_999);
    expect(price(odd, "2026-12-25 10:00", 30)).toBe(5_000);
  });

  it("trecho sem preço é erro, no começo, no meio e no fim", () => {
    const gaps = [rule(5, "10:00", "11:00", 100), rule(5, "12:00", "13:00", 100)];
    expectCode(() => price(gaps, "2026-12-25 09:30", 60), "faixa-sem-preco");
    expectCode(() => price(gaps, "2026-12-25 10:30", 120), "faixa-sem-preco");
    expectCode(() => price(gaps, "2026-12-25 12:30", 60), "faixa-sem-preco");
    expectCode(() => price([], "2026-12-25 10:00", 60), "faixa-sem-preco");
  });

  it("dois preços para o mesmo trecho é erro", () => {
    const double = [rule(5, "10:00", "12:00", 100), rule(5, "11:00", "13:00", 200)];
    expectCode(() => price(double, "2026-12-25 11:00", 60), "faixas-sobrepostas");
    expect(price(double, "2026-12-25 10:00", 60)).toBe(100);
  });

  it("segue o fuso da quadra", () => {
    expect(price(rules, "2026-12-25 17:30", 60, "America/Manaus")).toBe(12_500);
  });

  it("cobra pelo tempo real quando o relógio muda", () => {
    const saturday = [rule(6, "22:00", "00:00", 10_000), rule(0, "00:00", "03:00", 20_000)];
    // 23:30 + 1h: a meia-noite virou 01:00, e a segunda metade é de domingo.
    expect(price(saturday, "2018-11-03 23:30", 60)).toBe(5_000 + 10_000);
    // 23:00 aconteceu duas vezes: 2h seguidas ainda são de sábado.
    expect(price(saturday, "2018-02-17 23:00", 120)).toBe(20_000);
  });

  it("recusa preço zero, negativo ou quebrado", () => {
    for (const cents of [0, -100, 99.5, NaN]) {
      const rules = [rule(5, "10:00", "12:00", cents)];
      expectCode(() => price(rules, "2026-12-25 10:00", 60), "preco-invalido");
      expect(checkPriceRules(rules)).toMatchObject({ ok: false, code: "preco-invalido" });
    }
  });
});

describe("checkPriceRules", () => {
  it("aceita faixas coladas e aponta sobreposição", () => {
    const morning = rule(5, "08:00", "18:00", 10_000);
    expect(checkPriceRules([morning, rule(5, "18:00", "01:00", 15_000)])).toEqual({ ok: true });
    expect(checkPriceRules([morning, rule(5, "17:30", "01:00", 15_000)])).toMatchObject({
      ok: false,
      code: "faixas-sobrepostas",
    });
  });
});

describe("unpricedOpeningHours", () => {
  const open = (weekday: Weekday, start: string, end: string) => ({ weekday, start, end });

  it("aceita preço que cobre o funcionamento, inteiro ou em partes coladas", () => {
    const hours = [open(5, "18:00", "01:00"), open(6, "08:00", "12:00")];
    const rules = [
      rule(5, "17:00", "22:00", 10_000),
      rule(5, "22:00", "01:00", 15_000),
      rule(6, "08:00", "12:00", 20_000),
    ];
    expect(unpricedOpeningHours(hours, rules)).toEqual([]);
    expect(unpricedOpeningHours([], [])).toEqual([]);
  });

  it("aponta a faixa com começo, meio ou fim sem preço", () => {
    const hours = [open(1, "08:00", "12:00"), open(2, "08:00", "12:00"), open(3, "08:00", "12:00")];
    const rules = [
      rule(1, "08:30", "12:00", 10_000),
      rule(2, "08:00", "10:00", 10_000),
      rule(2, "10:30", "12:00", 10_000),
      rule(3, "08:00", "11:30", 10_000),
    ];
    expect(unpricedOpeningHours(hours, rules)).toEqual(hours);
    expect(unpricedOpeningHours(hours, [])).toEqual(hours);
  });

  it("a madrugada de sábado para domingo conta o preço de domingo", () => {
    const hours = [open(6, "20:00", "02:00")];
    const saturday = rule(6, "20:00", "00:00", 10_000);
    expect(unpricedOpeningHours(hours, [saturday])).toEqual(hours);
    expect(unpricedOpeningHours(hours, [saturday, rule(0, "00:00", "02:00", 12_000)])).toEqual([]);
  });
});
