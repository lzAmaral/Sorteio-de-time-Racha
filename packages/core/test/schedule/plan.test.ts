import { describe, expect, it } from "vitest";
import { seededRng } from "../../src/random";
import {
  bookingPriceCents,
  checkOpeningHours,
  checkPriceRules,
  groupOpeningHours,
  openingHoursFromGroups,
  overlappingDays,
  pricePlanFromRules,
  priceRulesFromPlan,
  unpricedOpeningHours,
  weeklyPrices,
} from "../../src/schedule";
import type { HoursGroup, PricePlan, Weekday } from "../../src/schedule";
import { at } from "./helpers";

const ALL: Weekday[] = [1, 2, 3, 4, 5, 6, 0];
const WORKDAYS: Weekday[] = [1, 2, 3, 4, 5];
const WEEKEND: Weekday[] = [6, 0];

const everyDay = (start: string, end: string) =>
  openingHoursFromGroups([{ weekdays: ALL, start, end }]);

const night = (centsPerHour: number, weekdays = ALL) => ({
  weekdays,
  start: "18:00",
  end: null,
  centsPerHour,
});
const wholeDay = (weekdays: Weekday[], centsPerHour: number) => ({
  weekdays,
  start: null,
  end: null,
  centsPerHour,
});

describe("funcionamento", () => {
  it("vai de grupos para uma faixa por dia e volta", () => {
    const groups: HoursGroup[] = [
      { weekdays: WORKDAYS, start: "18:00", end: "01:00" },
      { weekdays: WEEKEND, start: "08:00", end: "23:00" },
    ];
    const hours = openingHoursFromGroups(groups);
    expect(hours).toHaveLength(7);
    expect(hours[4]).toEqual({ weekday: 5, start: "18:00", end: "01:00" });
    expect(checkOpeningHours(hours)).toEqual({ ok: true });
    expect(groupOpeningHours(hours)).toEqual(groups);
  });

  it("põe na frente o horário que vale em mais dias", () => {
    const hours = openingHoursFromGroups([
      { weekdays: [1], start: "20:00", end: "23:00" },
      { weekdays: [2, 3, 4], start: "18:00", end: "23:00" },
    ]);
    expect(groupOpeningHours(hours).map(({ weekdays }) => weekdays)).toEqual([[2, 3, 4], [1]]);
  });

  it("guarda dia com pausa no meio", () => {
    const groups: HoursGroup[] = [
      { weekdays: [1], start: "08:00", end: "12:00" },
      { weekdays: [1], start: "14:00", end: "22:00" },
    ];
    expect(groupOpeningHours(openingHoursFromGroups(groups))).toEqual(groups);
  });

  it("diz quais dias se cruzam na madrugada", () => {
    const hours = (end: string, saturday: string) =>
      openingHoursFromGroups([
        { weekdays: [5], start: "18:00", end },
        { weekdays: [6], start: saturday, end: "22:00" },
      ]);
    expect(overlappingDays(hours("03:00", "02:00"))).toEqual([5, 6]);
    expect(overlappingDays(hours("02:00", "02:00"))).toBeNull();
    expect(overlappingDays([])).toBeNull();
  });

  it("vê o cruzamento de sábado com domingo, na virada da semana", () => {
    const hours = openingHoursFromGroups([
      { weekdays: [6], start: "18:00", end: "03:00" },
      { weekdays: [0], start: "02:00", end: "22:00" },
    ]);
    expect(overlappingDays(hours)).toEqual([6, 0]);
    expect(checkOpeningHours(hours).ok).toBe(false);
  });
});

describe("preços", () => {
  it("todo dia das 18h à 1h por R$ 120, sábado R$ 150", () => {
    const hours = everyDay("18:00", "01:00");
    const plan: PricePlan = { centsPerHour: 12_000, exceptions: [wholeDay([6], 15_000)] };
    const rules = priceRulesFromPlan(hours, plan);

    expect(rules).toHaveLength(7);
    expect(checkPriceRules(rules)).toEqual({ ok: true });
    expect(unpricedOpeningHours(hours, rules)).toEqual([]);
    expect(pricePlanFromRules(hours, rules)).toEqual(plan);

    // A madrugada de sábado é da noite de sexta; a de domingo, da noite de sábado.
    const priceOf = (start: string) =>
      bookingPriceCents({ priceRules: rules, startsAt: at(start), durationMinutes: 60 });
    expect(priceOf("2026-12-26 00:00")).toBe(12_000);
    expect(priceOf("2026-12-26 18:00")).toBe(15_000);
    expect(priceOf("2026-12-27 00:00")).toBe(15_000);
    expect(priceOf("2026-12-27 18:00")).toBe(12_000);
  });

  it("divide o dia quando a noite custa mais", () => {
    const hours = openingHoursFromGroups([{ weekdays: [5], start: "08:00", end: "01:00" }]);
    const plan: PricePlan = { centsPerHour: 8_000, exceptions: [night(12_000, [5])] };
    const rules = priceRulesFromPlan(hours, plan);
    expect(rules).toEqual([
      { weekday: 5, start: "08:00", end: "18:00", centsPerHour: 8_000 },
      { weekday: 5, start: "18:00", end: "01:00", centsPerHour: 12_000 },
    ]);
    expect(pricePlanFromRules(hours, rules)).toEqual(plan);
  });

  it("noite e fim de semana juntos: vale o último da lista", () => {
    const hours = everyDay("08:00", "23:00");
    const plan: PricePlan = {
      centsPerHour: 8_000,
      exceptions: [night(12_000), wholeDay(WEEKEND, 15_000)],
    };
    const rules = priceRulesFromPlan(hours, plan);
    expect(weeklyPrices(hours, rules)).toEqual([
      {
        weekdays: WORKDAYS,
        parts: [
          { start: "08:00", end: "18:00", centsPerHour: 8_000 },
          { start: "18:00", end: "23:00", centsPerHour: 12_000 },
        ],
      },
      { weekdays: WEEKEND, parts: [{ start: "08:00", end: "23:00", centsPerHour: 15_000 }] },
    ]);
    // Na volta, a noite já vem sem os dias que o fim de semana cobriu.
    expect(pricePlanFromRules(hours, rules)).toEqual({
      centsPerHour: 8_000,
      exceptions: [night(12_000, WORKDAYS), wholeDay(WEEKEND, 15_000)],
    });
  });

  it("a exceção que vai até fechar acompanha a hora nova", () => {
    const plan: PricePlan = { centsPerHour: 8_000, exceptions: [night(12_000)] };
    for (const [end, close] of [["22:00", "22:00"], ["02:00", "02:00"]] as const) {
      const [monday] = weeklyPrices(
        everyDay("08:00", end),
        priceRulesFromPlan(everyDay("08:00", end), plan),
      );
      expect(monday!.parts.at(-1)).toEqual({ start: "18:00", end: close, centsPerHour: 12_000 });
    }
  });

  it("madrugada com preço próprio, em quem abre de noite", () => {
    const hours = everyDay("18:00", "02:00");
    const plan: PricePlan = {
      centsPerHour: 12_000,
      exceptions: [{ weekdays: ALL, start: "00:00", end: null, centsPerHour: 9_000 }],
    };
    const rules = priceRulesFromPlan(hours, plan);
    expect(rules.slice(0, 2)).toEqual([
      { weekday: 1, start: "18:00", end: "00:00", centsPerHour: 12_000 },
      { weekday: 2, start: "00:00", end: "02:00", centsPerHour: 9_000 },
    ]);
    expect(pricePlanFromRules(hours, rules)).toEqual(plan);
  });

  it("aberto 24 horas, com preço que atravessa a meia-noite", () => {
    const hours = everyDay("00:00", "00:00");
    const rules = priceRulesFromPlan(hours, {
      centsPerHour: 12_000,
      exceptions: [{ weekdays: ALL, start: "22:00", end: "06:00", centsPerHour: 7_000 }],
    });
    expect(unpricedOpeningHours(hours, rules)).toEqual([]);
    expect(weeklyPrices(hours, rules)[0]!.parts).toEqual([
      { start: "00:00", end: "06:00", centsPerHour: 7_000 },
      { start: "06:00", end: "22:00", centsPerHour: 12_000 },
      { start: "22:00", end: "00:00", centsPerHour: 7_000 },
    ]);
  });

  it("a exceção acaba quando a quadra fecha, sem chegar à manhã seguinte", () => {
    const hours = everyDay("06:00", "23:00");
    const rules = priceRulesFromPlan(hours, {
      centsPerHour: 8_000,
      exceptions: [{ weekdays: [4], start: "18:00", end: "07:00", centsPerHour: 12_000 }],
    });
    const [, thursday] = weeklyPrices(hours, rules);
    expect(thursday).toEqual({
      weekdays: [4],
      parts: [
        { start: "06:00", end: "18:00", centsPerHour: 8_000 },
        { start: "18:00", end: "23:00", centsPerHour: 12_000 },
      ],
    });
  });

  it("sem o valor de sempre, mostra qual horário ficou sem preço", () => {
    const hours = everyDay("08:00", "23:00");
    const rules = priceRulesFromPlan(hours, { centsPerHour: null, exceptions: [night(12_000)] });
    const missing = weeklyPrices(hours, rules).map(({ weekdays, parts }) => ({
      weekdays,
      parts: parts.filter((part) => part.centsPerHour === null),
    }));
    expect(missing).toEqual([
      { weekdays: ALL, parts: [{ start: "08:00", end: "18:00", centsPerHour: null }] },
    ]);
  });

  it("não precisa do valor de sempre se as exceções cobrem tudo", () => {
    const hours = everyDay("18:00", "23:00");
    const rules = priceRulesFromPlan(hours, { centsPerHour: null, exceptions: [night(12_000)] });
    expect(unpricedOpeningHours(hours, rules)).toEqual([]);
  });

  it("exceção em dia fechado ou fora do horário não gera faixa", () => {
    const hours = openingHoursFromGroups([{ weekdays: [1], start: "08:00", end: "17:00" }]);
    for (const exception of [night(12_000), wholeDay(WEEKEND, 12_000)]) {
      expect(priceRulesFromPlan(hours, { centsPerHour: null, exceptions: [exception] })).toEqual([]);
    }
  });

  it("quadra sem horário ou sem preço volta vazia", () => {
    const empty = { centsPerHour: null, exceptions: [] };
    expect(pricePlanFromRules([], [])).toEqual(empty);
    expect(pricePlanFromRules(everyDay("18:00", "23:00"), [])).toEqual(empty);
    expect(weeklyPrices([], [])).toEqual([]);
  });
});

describe("de volta para editar", () => {
  const roundTrip = (hours: HoursGroup[], plan: PricePlan) => {
    const opening = openingHoursFromGroups(hours);
    return pricePlanFromRules(opening, priceRulesFromPlan(opening, plan));
  };

  it("prefere o jeito como o dono falaria, mesmo quando a noite ocupa mais horas", () => {
    const plan: PricePlan = { centsPerHour: 8_000, exceptions: [night(12_000)] };
    expect(roundTrip([{ weekdays: ALL, start: "17:00", end: "23:00" }], plan)).toEqual(plan);
  });

  it("reconhece a manhã mais barata", () => {
    const plan: PricePlan = {
      centsPerHour: 12_000,
      exceptions: [{ weekdays: ALL, start: null, end: "12:00", centsPerHour: 8_000 }],
    };
    expect(roundTrip([{ weekdays: ALL, start: "08:00", end: "23:00" }], plan)).toEqual(plan);
  });

  it("o sábado que só abre à noite continua na exceção da noite", () => {
    const hours: HoursGroup[] = [
      { weekdays: WORKDAYS, start: "08:00", end: "23:00" },
      { weekdays: [6], start: "18:00", end: "23:00" },
    ];
    const plan: PricePlan = {
      centsPerHour: 8_000,
      exceptions: [night(12_000, [...WORKDAYS, 6])],
    };
    expect(roundTrip(hours, plan)).toEqual(plan);
  });

  it("a pausa do meio do dia não divide a exceção", () => {
    const hours: HoursGroup[] = [
      { weekdays: ALL, start: "08:00", end: "12:00" },
      { weekdays: ALL, start: "14:00", end: "22:00" },
    ];
    const plan: PricePlan = { centsPerHour: 8_000, exceptions: [wholeDay(WEEKEND, 12_000)] };
    expect(roundTrip(hours, plan)).toEqual(plan);
  });

  it("editar e salvar sem mexer em nada não muda nenhum preço", () => {
    const rng = seededRng(2026);
    const pick = <T,>(options: readonly T[]) => options[Math.floor(rng() * options.length)]!;
    const some = () => ALL.filter(() => rng() < 0.5);
    const time = () => `${String(Math.floor(rng() * 24)).padStart(2, "0")}:${pick(["00", "30"])}`;
    const prices = [6_000, 9_050, 12_000];

    let checked = 0;
    for (let i = 0; i < 3_000; i++) {
      const early = some();
      const hours = openingHoursFromGroups([
        { weekdays: early, start: time(), end: time() },
        { weekdays: ALL.filter((day) => !early.includes(day)), start: time(), end: time() },
      ]);
      if (!checkOpeningHours(hours).ok) continue;
      const rules = priceRulesFromPlan(hours, {
        centsPerHour: pick(prices),
        exceptions: Array.from({ length: Math.floor(rng() * 4) }, () => ({
          weekdays: some(),
          start: pick([null, time()]),
          end: pick([null, time()]),
          centsPerHour: pick(prices),
        })),
      });
      expect(checkPriceRules(rules)).toEqual({ ok: true });
      expect(unpricedOpeningHours(hours, rules)).toEqual([]);
      const again = priceRulesFromPlan(hours, pricePlanFromRules(hours, rules));
      expect(weeklyPrices(hours, again)).toEqual(weeklyPrices(hours, rules));
      checked++;
    }
    expect(checked).toBeGreaterThan(1_500);
  });
});
