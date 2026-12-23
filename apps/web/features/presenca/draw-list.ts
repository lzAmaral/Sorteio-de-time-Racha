import type { Racha } from "@racha/contracts";

/*
 * A lista de presença a caminho do sorteio. Vai pela aba, e não pelo endereço: nome de
 * jogador não fica no histórico.
 */

export interface DrawList extends Pick<Racha, "token" | "confirmed" | "waitlist"> {
  /** De que jogo é, pronto para a tela: o sorteio não carrega o que formata datas. */
  title: string;
}

const KEY = "racha:para-sortear";

/** Vale quando a aba não deixa gravar: ir para o sorteio não recarrega a página. */
let memory: DrawList | null = null;

export function leaveDrawList(list: DrawList): void {
  memory = list;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Segue pela memória.
  }
}

/** Entrega a lista uma vez só: recarregar o sorteio não a traz de volta. */
export function takeDrawList(): DrawList | null {
  let list = memory;
  memory = null;
  try {
    list ??= JSON.parse(sessionStorage.getItem(KEY) ?? "null") as DrawList | null;
    sessionStorage.removeItem(KEY);
  } catch {
    // Sem acesso, ou conteúdo estragado: vale o que estava na memória.
  }
  return list;
}
