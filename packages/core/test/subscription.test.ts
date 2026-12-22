import { describe, expect, it } from "vitest";
import { localToUtc, paidPeriod, subscriptionStatus, utcToLocal } from "../src";

/** "2027-01-31 10:00" no horário de Brasília → UTC. */
const at = (local: string) => {
  const [date, time] = local.split(" ") as [string, string];
  return localToUtc({ date, time });
};
const local = (instant: number) => {
  const { date, time } = utcToLocal(instant);
  return `${date} ${time}`;
};

/** Início e fim, no horário de Brasília. */
const period = (paidAt: string, paidUntil: string | null, months: number) => {
  const { startsAt, endsAt } = paidPeriod({
    paidAt: at(paidAt),
    paidUntil: paidUntil === null ? null : at(paidUntil),
    months,
  });
  return [local(startsAt), local(endsAt)];
};

describe("início do período pago", () => {
  it("na primeira compra, começa no pagamento", () => {
    expect(period("2027-01-05 10:00", null, 1)).toEqual(["2027-01-05 10:00", "2027-02-05 10:00"]);
  });

  it("renovar antes do fim soma ao prazo", () => {
    expect(period("2027-01-28 09:00", "2027-02-05 10:00", 1)).toEqual([
      "2027-02-05 10:00",
      "2027-03-05 10:00",
    ]);
  });

  it("renovar depois de vencer começa no pagamento, sem cobrar os dias parados", () => {
    expect(period("2027-02-20 15:30", "2027-02-05 10:00", 3)).toEqual([
      "2027-02-20 15:30",
      "2027-05-20 15:30",
    ]);
  });

  it("no instante exato do vencimento, os dois casos dão o mesmo", () => {
    expect(period("2027-02-05 10:00", "2027-02-05 10:00", 1)).toEqual([
      "2027-02-05 10:00",
      "2027-03-05 10:00",
    ]);
  });
});

describe("mês de calendário", () => {
  it.each([
    ["2027-01-31 12:00", 1, "2027-02-28 12:00"],
    ["2028-01-31 12:00", 1, "2028-02-29 12:00"],
    ["2027-01-29 12:00", 1, "2027-02-28 12:00"],
    ["2027-03-31 12:00", 1, "2027-04-30 12:00"],
    ["2026-11-30 12:00", 3, "2027-02-28 12:00"],
    ["2026-12-31 12:00", 3, "2027-03-31 12:00"],
    ["2026-12-15 12:00", 1, "2027-01-15 12:00"],
    ["2027-02-28 12:00", 1, "2027-03-28 12:00"],
  ])("%s + %i mês(es) = %s", (from, months, until) => {
    expect(period(from, null, months)[1]).toBe(until);
  });

  it("conta o dia em Brasília, e não em UTC", () => {
    // 31/01 às 22h em Brasília já é 01/02 em UTC, que daria 01/03.
    const paidAt = Date.UTC(2027, 1, 1, 1);
    expect(local(paidAt)).toBe("2027-01-31 22:00");
    const { endsAt } = paidPeriod({ paidAt, paidUntil: null, months: 1 });
    expect(endsAt).toBe(Date.UTC(2027, 2, 1, 1));
    expect(local(endsAt)).toBe("2027-02-28 22:00");
  });

  it("mantém segundos e milissegundos: períodos seguidos se encostam", () => {
    const paidAt = Date.UTC(2027, 0, 5, 13, 7, 42, 123);
    const first = paidPeriod({ paidAt, paidUntil: null, months: 1 });
    expect(first).toEqual({ startsAt: paidAt, endsAt: Date.UTC(2027, 1, 5, 13, 7, 42, 123) });
    const second = paidPeriod({ paidAt: paidAt + 1, paidUntil: first.endsAt, months: 1 });
    expect(second).toEqual({
      startsAt: first.endsAt,
      endsAt: Date.UTC(2027, 2, 5, 13, 7, 42, 123),
    });
  });

  it("hora que o relógio pula não impede a liberação", () => {
    // 04/11/2018: em Brasília, 00:00 virou 01:00.
    expect(period("2018-10-04 00:30", null, 1)[1]).toBe("2018-11-04 01:00");
  });
});

describe("situação da mensalidade", () => {
  const status = (now: string, paidUntil: string) => {
    const { status, daysLeft } = subscriptionStatus(at(paidUntil), at(now));
    return `${status} ${daysLeft}`;
  };

  it("quem nunca pagou não está vencido", () => {
    expect(subscriptionStatus(null, at("2027-01-05 10:00"))).toEqual({
      status: "nenhuma",
      daysLeft: 0,
    });
  });

  it.each([
    ["2027-01-05 10:00", "2027-02-05 10:00", "em-dia 31"],
    ["2027-01-05 23:59", "2027-01-13 00:00", "em-dia 8"],
    ["2027-01-05 00:00", "2027-01-12 23:59", "vence-logo 7"],
    ["2027-01-05 10:00", "2027-01-06 09:00", "vence-logo 1"],
    ["2027-01-05 23:50", "2027-01-06 00:10", "vence-logo 1"],
    ["2027-01-05 10:00", "2027-01-05 10:01", "vence-logo 0"],
    ["2027-01-05 10:00", "2027-01-05 10:00", "vencida 0"],
    ["2027-01-05 10:00", "2026-12-20 10:00", "vencida 0"],
  ])("em %s, paga até %s: %s", (now, paidUntil, expected) => {
    expect(status(now, paidUntil)).toBe(expected);
  });

  it("conta os dias em Brasília, e não em UTC", () => {
    // 22h de 05/01 em Brasília já é dia 06 em UTC; o fim, às 20h de 13/01, ainda é dia 13.
    expect(status("2027-01-05 22:00", "2027-01-13 20:00")).toBe("em-dia 8");
  });
});
