import { expect, it } from "vitest";
import { newId } from "../src";

it("gera IDs de 25 letras minúsculas e números, sem repetir", () => {
  const ids = Array.from({ length: 2_000 }, newId);
  expect(ids.every((id) => /^[0-9a-z]{25}$/.test(id))).toBe(true);
  expect(new Set(ids).size).toBe(ids.length);
  // Todo caractere do alfabeto aparece: nenhum ficou de fora do sorteio.
  expect(new Set(ids.join("")).size).toBe(36);
});
