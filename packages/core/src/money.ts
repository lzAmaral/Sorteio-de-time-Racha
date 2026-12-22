/** Centavos → "R$ 1.200,50". Com `short`, valor redondo sai sem os centavos: "R$ 120". */
export function formatCents(cents: number, { short = false } = {}): string {
  const digits = String(cents).padStart(3, "0");
  const reais = digits.slice(0, -2).replace(/\B(?=(?:\d{3})+$)/g, ".");
  const rest = digits.slice(-2);
  // Espaço que não quebra: o "R$" nunca fica sozinho no fim da linha.
  return `R$\u00a0${reais}${short && rest === "00" ? "" : `,${rest}`}`;
}

/**
 * Valor em reais do jeito que a pessoa digita ("120", "120,5", "R$ 1.200,50") → centavos.
 * `null` se não der para entender. Só manipula texto: multiplicar por 100 erraria centavo.
 */
export function parseCents(text: string): number | null {
  const compact = text.replace(/R\$|\s/gi, "");
  const thousands = /^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(compact);
  // Fora do milhar, ponto e vírgula valem o mesmo: "120.50" vem do teclado numérico.
  const plain = thousands ? compact.replace(/\./g, "") : compact.replace(".", ",");
  const match = /^(\d{1,9})(?:,(\d{1,2})?)?$/.exec(plain);
  return match ? Number(match[1] + (match[2] ?? "").padEnd(2, "0")) : null;
}
