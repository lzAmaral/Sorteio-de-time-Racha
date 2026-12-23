import { DEFAULT_SKILL } from "./parser";
import type { Player } from "./types";

/** Quem respondeu que vai. Não tem nota: ela é só do organizador. */
export interface Attendee {
  name: string;
  goalkeeper: boolean;
}

/** Quem vai a um jogo, na ordem de confirmação. */
export interface AttendanceList {
  confirmed: readonly Attendee[];
  /** Quem confirmou depois do limite. */
  waitlist: readonly Attendee[];
}

/**
 * A lista de presença como lista do sorteio: quem confirmou joga, quem está na fila entra
 * como reserva. Os nomes não passam pelo `parseList`, então "Sexta-feira" e "Pedro 2" chegam
 * como a pessoa escreveu. Goleiro é o que ela respondeu para este jogo.
 *
 * `skillOf` traz a nota que o organizador já deu ao nome; sem nota, vale a do meio.
 */
export function playersFromAttendance(
  { confirmed, waitlist }: AttendanceList,
  skillOf: (name: string) => number | undefined = () => undefined,
): Player[] {
  return [...confirmed, ...waitlist].map(({ name, goalkeeper }, index) => ({
    id: `presenca-${index}`,
    name,
    skill: skillOf(name) ?? DEFAULT_SKILL,
    isGoalkeeper: goalkeeper,
    isReserve: index >= confirmed.length,
  }));
}

/** Se dois nomes são iguais para quem lê: "joao", "João" e " JOÃO ". */
export const isSameName = (a: string, b: string): boolean => plain(a) === plain(b);

const plain = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
