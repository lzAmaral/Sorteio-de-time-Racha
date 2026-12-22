import { describe, expect, it } from "vitest";
import { bookingBlocks } from "../../src/schedule";
import { at, expectCode } from "./helpers";

describe("bookingBlocks", () => {
  it("lista os inícios UTC, atravessando a virada do ano", () => {
    const blocks = bookingBlocks(at("2026-12-31 23:00"), 90);
    expect(blocks.map((b) => new Date(b).toISOString())).toEqual([
      "2027-01-01T02:00:00.000Z",
      "2027-01-01T02:30:00.000Z",
      "2027-01-01T03:00:00.000Z",
    ]);
  });

  it("reservas encostadas não dividem bloco; sobrepostas dividem", () => {
    const first = bookingBlocks(at("2026-12-25 19:00"), 60);
    const next = bookingBlocks(at("2026-12-25 20:00"), 60);
    const overlapping = bookingBlocks(at("2026-12-25 19:30"), 60);
    expect(first.filter((b) => next.includes(b))).toEqual([]);
    expect(first.filter((b) => overlapping.includes(b))).toEqual([at("2026-12-25 19:30")]);
  });

  it("recusa início fora da grade e duração inválida", () => {
    const start = at("2026-12-25 19:00");
    expectCode(() => bookingBlocks(start + 15 * 60_000, 60), "fora-da-grade");
    expectCode(() => bookingBlocks(start + 1, 60), "fora-da-grade");
    expectCode(() => bookingBlocks(start, 0), "duracao-invalida");
    expectCode(() => bookingBlocks(start, 40), "duracao-invalida");
    expectCode(() => bookingBlocks(start, Infinity), "duracao-invalida");
  });
});
