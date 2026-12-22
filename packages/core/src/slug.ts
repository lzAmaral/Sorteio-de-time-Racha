const MIN_LENGTH = 3;
const MAX_LENGTH = 40;

/**
 * Endereço de página a partir do nome da quadra: "Arena do Zé" → "arena-do-ze". Só letras
 * minúsculas sem acento, números e hífen, de 3 a 40 caracteres, com qualquer nome.
 *
 * `suffix` diferencia nomes iguais ("arena-do-ze-2"): o nome é cortado para ele caber.
 */
export function slugFromName(name: string, suffix = ""): string {
  const words = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  // "Zé" fica curto demais, e um nome só de emoji fica vazio.
  if (words.join("-").length < MIN_LENGTH) words.unshift("quadra");

  const tail = suffix && `-${suffix}`;
  return shorten(words.join("-"), MAX_LENGTH - tail.length) + tail;
}

/** Corta entre palavras. Uma palavra que sozinha não cabe é cortada no meio. */
function shorten(slug: string, max: number): string {
  if (slug.length <= max) return slug;
  const lastWordEnd = slug.lastIndexOf("-", max);
  return slug.slice(0, lastWordEnd >= MIN_LENGTH ? lastWordEnd : max);
}
