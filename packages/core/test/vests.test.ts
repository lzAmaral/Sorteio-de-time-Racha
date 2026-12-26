import { describe, expect, it } from "vitest";
import { VESTS } from "../src/vests";

/** Contraste entre duas cores, pela conta da WCAG. */
function contrast(a: string, b: string): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

function luminance(hex: string): number {
  const [red, green, blue] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

describe("VESTS", () => {
  it.each(VESTS)("dá para ler a letra em cima do colete $name", ({ hex, textHex }) => {
    expect(contrast(hex, textHex)).toBeGreaterThanOrEqual(4.5);
  });
});
