import type { FormStart } from "./booking-form";

/*
 * A reserva que estava sendo digitada quando a sessão acabou. Entrar de novo passa pelo
 * Google e recarrega a página; na volta, o formulário abre como estava. Fica só na aba, só
 * até ser lida, e sair da conta apaga (`clearDrafts`).
 */
const KEY = "racha:agenda:reserva:v1";

export function keepForm(accountId: string, start: FormStart): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ accountId, start }));
  } catch {
    // Sem armazenamento, a pessoa digita de novo.
  }
}

/** Lê e apaga. */
export function takeForm(accountId: string): FormStart | undefined {
  try {
    const saved = window.sessionStorage.getItem(KEY);
    if (!saved) return undefined;
    window.sessionStorage.removeItem(KEY);
    const draft = JSON.parse(saved) as { accountId: string; start: FormStart };
    return draft.accountId === accountId ? draft.start : undefined;
  } catch {
    return undefined;
  }
}
