import type { StepId } from "./steps";

/*
 * O que foi digitado e ainda não chegou ao servidor, guardado neste aparelho. Sobrevive a
 * recarregar, a cair a internet e a sessão acabar no meio.
 *
 * É separado por conta: o vendedor cadastra várias quadras no mesmo celular, e o telefone e
 * a chave Pix de um dono não podem aparecer para o outro. Sair da conta apaga tudo.
 */

interface Draft {
  /** `requestId` da criação da quadra. A mesma até dar certo, para nunca criar duas. */
  requestId?: string;
  steps: Partial<Record<StepId, unknown>>;
}

/** Mude a versão se o formato de algum passo mudar: o rascunho antigo é ignorado. */
const PREFIX = "racha:cadastro:v1:";

/** Para quando o navegador não deixa gravar: vale enquanto a página estiver aberta. */
const memory = new Map<string, string>();

function read(accountId: string): Draft {
  const key = PREFIX + accountId;
  try {
    const saved = memory.get(key) ?? window.localStorage.getItem(key);
    const draft = saved ? (JSON.parse(saved) as Draft) : null;
    if (draft?.steps) return draft;
  } catch {
    // Sem acesso ao armazenamento, ou conteúdo estragado: começa vazio.
  }
  return { steps: {} };
}

function write(accountId: string, draft: Draft): void {
  const key = PREFIX + accountId;
  const text = JSON.stringify(draft);
  try {
    window.localStorage.setItem(key, text);
    memory.delete(key);
  } catch {
    memory.set(key, text);
  }
}

export const readStep = <Values>(accountId: string, step: StepId) =>
  read(accountId).steps[step] as Values | undefined;

export function saveStep(accountId: string, step: StepId, values: unknown): void {
  const draft = read(accountId);
  write(accountId, { ...draft, steps: { ...draft.steps, [step]: values } });
}

export function clearStep(accountId: string, step: StepId): void {
  const { [step]: _, ...steps } = read(accountId).steps;
  write(accountId, { ...read(accountId), steps });
}

/** A `requestId` para criar a quadra desta conta. */
export function arenaRequestId(accountId: string): string {
  const draft = read(accountId);
  const requestId = draft.requestId ?? crypto.randomUUID();
  if (!draft.requestId) write(accountId, { ...draft, requestId });
  return requestId;
}

/** O que a agenda guarda neste aparelho: recusa por enviar e reserva por terminar. */
const AGENDA_PREFIX = "racha:agenda:";

export function clearDrafts(): void {
  memory.clear();
  try {
    for (const storage of [window.localStorage, window.sessionStorage]) {
      for (const key of Object.keys(storage)) {
        if (key.startsWith(PREFIX) || key.startsWith(AGENDA_PREFIX)) storage.removeItem(key);
      }
    }
  } catch {
    // Sem acesso, não há o que apagar.
  }
}
