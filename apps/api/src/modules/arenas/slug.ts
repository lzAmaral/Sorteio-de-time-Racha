import { slugFromName } from "@racha/core";
import { newId } from "@racha/db";

/** Caminhos do site e da API. O endereço de uma quadra não pode se passar por um deles. */
const RESERVED = new Set([
  "admin",
  "api",
  "entrar",
  "painel",
  "privacidade",
  "quadras",
  "reserva",
  "sorteio",
  "termos",
  "vaiterracha",
]);

export const isReservedSlug = (slug: string) => RESERVED.has(slug);

/** Endereços a tentar para a quadra, do melhor para o que com certeza está livre. */
export function slugCandidates(name: string): string[] {
  return [
    slugFromName(name),
    slugFromName(name, "2"),
    slugFromName(name, "3"),
    slugFromName(name, newId().slice(0, 8)),
  ].filter((slug) => !isReservedSlug(slug));
}
