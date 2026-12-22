import { describe, expect, it } from "vitest";
import { formatCents, parseCents } from "../src";

describe("formatCents", () => {
  it.each([
    [12_000, "R$ 120,00", "R$ 120"],
    [12_050, "R$ 120,50", "R$ 120,50"],
    [5, "R$ 0,05", "R$ 0,05"],
    [0, "R$ 0,00", "R$ 0"],
    [120_000, "R$ 1.200,00", "R$ 1.200"],
    [1_234_567_89, "R$ 1.234.567,89", "R$ 1.234.567,89"],
  ])("%i centavos", (cents, full, short) => {
    expect(formatCents(cents).replace("\u00a0", " ")).toBe(full);
    expect(formatCents(cents, { short: true }).replace("\u00a0", " ")).toBe(short);
  });
});

describe("parseCents", () => {
  it.each([
    ["120", 12_000],
    ["120,5", 12_050],
    ["120,50", 12_050],
    ["120,", 12_000],
    ["120.50", 12_050],
    ["1.200", 120_000],
    ["1.200,50", 120_050],
    ["R$ 1.200,50", 120_050],
    [" 90 ", 9_000],
    ["0", 0],
    ["1,15", 115],
  ])("entende %j", (text, cents) => {
    expect(parseCents(text)).toBe(cents);
  });

  it.each(["", "abc", "-10", "12,345", "1.20.0", "10 por hora", "1e3"])("recusa %j", (text) => {
    expect(parseCents(text)).toBeNull();
  });

  it("volta igual ao que foi mostrado", () => {
    for (const cents of [1, 99, 100, 12_345, 999_999, 1_000_000]) {
      expect(parseCents(formatCents(cents))).toBe(cents);
      expect(parseCents(formatCents(cents, { short: true }))).toBe(cents);
    }
  });
});
