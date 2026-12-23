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

/**
 * Posição de uma pessoa na fila, a partir de zero, ou nulo se o nome não está nela.
 *
 * A lista não diz quem é quem, e pode ter dois "João". `last` é a posição que a pessoa tinha
 * da última vez: a fila só anda para a frente, então ela é o último João até ali. Só engana se,
 * entre duas visitas, o outro João sair e voltar para trás dela.
 */
export function placeInLine(
  line: readonly Attendee[],
  name: string,
  last: number = Infinity,
): number | null {
  for (let place = Math.min(last, line.length - 1); place >= 0; place--) {
    if (line[place]!.name === name) return place;
  }
  return null;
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
