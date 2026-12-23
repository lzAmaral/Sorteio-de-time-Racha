import type { BookingByLink } from "@racha/contracts";

/*
 * As listas das reservas que este aparelho já abriu. O link do grupo é igual para todos, então é
 * daqui que a tela sabe que quem abriu pode editar a lista.
 *
 * O token da reserva permite cancelar: só sai daqui no caminho da API. Nunca no endereço de
 * `/r`, na tela ou em mensagem.
 */

interface Organized {
  bookingToken: string;
  /** Fim do jogo. Depois dele, é apagada daqui. */
  endsAt: number;
}

const KEY = "racha:organizo";

/** Pelo token da lista. */
function read(): Record<string, Organized> {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? "null") as Record<string, Organized>) ?? {};
  } catch {
    // Sem acesso, ou conteúdo estragado: como se não houvesse nada.
    return {};
  }
}

/** Quem abre a reserva pode editar a lista dela, neste aparelho. */
export function rememberList(rachaToken: string, { token, endsAt }: BookingByLink): void {
  const current = Object.entries(read()).filter(([, saved]) => saved.endsAt > Date.now());
  const lists = { ...Object.fromEntries(current), [rachaToken]: { bookingToken: token, endsAt } };
  try {
    localStorage.setItem(KEY, JSON.stringify(lists));
  } catch {
    // Sem gravar, a lista abre como para o resto do grupo.
  }
}

/** O token da reserva desta lista, ou nulo para quem não organiza. */
export const bookingTokenOf = (rachaToken: string): string | null =>
  read()[rachaToken]?.bookingToken ?? null;
