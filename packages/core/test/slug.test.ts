import { describe, expect, it } from "vitest";
import { slugFromName } from "../src";

describe("slugFromName", () => {
  it.each([
    ["Arena do Zé", "arena-do-ze"],
    ["  Society São João — Praça 7!  ", "society-sao-joao-praca-7"],
    ["ARENA_10 / Quadra nº 2", "arena-10-quadra-no-2"],
    ["Açaí & Futebol", "acai-futebol"],
    ["Zé", "quadra-ze"],
    ["⚽⚽", "quadra"],
    ["", "quadra"],
  ])("%s → %s", (name, slug) => {
    expect(slugFromName(name)).toBe(slug);
  });

  it("corta nome longo entre palavras, e no meio só a que não cabe sozinha", () => {
    const name = "Arena Society Complexo Esportivo Nossa Senhora da Conceição";
    expect(slugFromName(name)).toBe("arena-society-complexo-esportivo-nossa");
    expect(slugFromName(name, "k3x9")).toBe("arena-society-complexo-esportivo-k3x9");
    expect(slugFromName(`${"a".repeat(40)} bola`)).toBe("a".repeat(40));
    expect(slugFromName("b".repeat(60))).toHaveLength(40);
    expect(slugFromName(`a ${"b".repeat(60)}`)).toHaveLength(40);
  });

  it("o sufixo cabe mesmo com nome longo", () => {
    expect(slugFromName("Arena do Zé", "2")).toBe("arena-do-ze-2");
    expect(slugFromName("b".repeat(60), "k3x9")).toBe(`${"b".repeat(35)}-k3x9`);
  });

  it("sempre sai no formato do endereço, com qualquer texto", () => {
    const names = ["---", "ß", "İstanbul", "日本", "a", "é-", "1", "ﬁ", "x".repeat(200)];
    for (const name of names) {
      for (const suffix of ["", "2"]) {
        const slug = slugFromName(name, suffix);
        expect(slug, name).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
        expect(slug.length, name).toBeGreaterThanOrEqual(3);
        expect(slug.length, name).toBeLessThanOrEqual(40);
      }
    }
  });
});
