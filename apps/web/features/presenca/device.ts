import type { AttendanceInput, AttendanceReceipt, Racha } from "@racha/contracts";
import { firstName } from "@racha/core";
import { savedCustomer } from "@/features/reserva/device";

/*
 * O que este aparelho sabe das listas em que respondeu. A lista não diz qual resposta é de
 * quem, então é daqui que a tela tira "você está confirmado".
 *
 * `deviceId` funciona como senha: quem o tem troca a resposta. Só sai daqui no corpo do envio.
 */

export type Reply = Pick<AttendanceInput, "name" | "going"> & { goalkeeper: boolean };

interface SavedAnswer extends Reply {
  /** O da resposta, que a lista também mostra. */
  id: string;
}

/** A resposta que está na lista. */
export interface Answer extends SavedAnswer {
  /** Posição na fila, a partir de zero, ou nulo para quem não vai. */
  place: number | null;
}

interface SavedList {
  answer?: SavedAnswer;
  /** Enviada, sem saber se chegou. */
  pending?: Reply;
  /** Fim do jogo. Depois dele, a lista é apagada daqui. */
  endsAt: number;
}

interface Saved {
  deviceId: string;
  /** Para a próxima lista já vir preenchida. */
  name: string;
  goalkeeper: boolean;
  /** Pelo token. */
  lists: Record<string, SavedList>;
}

const KEY = "racha:presenca";

/** Para quando o navegador não deixa gravar: vale enquanto a página estiver aberta. */
let memory: Saved | null = null;

function read(): Saved | null {
  if (memory) return memory;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
    return saved?.deviceId && saved.lists ? saved : null;
  } catch {
    // Sem acesso, ou conteúdo estragado: como se não houvesse nada.
    return null;
  }
}

function write(saved: Saved): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
    memory = null;
  } catch {
    memory = saved;
  }
}

function writeList(saved: Saved, token: string, list: SavedList): void {
  const current = Object.entries(saved.lists).filter(([, { endsAt }]) => endsAt > Date.now());
  write({ ...saved, lists: { ...Object.fromEntries(current), [token]: list } });
}

/** Se a resposta continua aqui depois de fechar a página. Sem isso, não dá para trocá-la. */
export function canRemember(): boolean {
  try {
    localStorage.setItem("racha:teste", "1");
    localStorage.removeItem("racha:teste");
    return true;
  } catch {
    return false;
  }
}

/** Nome e posição para começar: os da última lista ou, para quem reservou, o primeiro nome. */
export function savedPlayer(): Pick<Reply, "name" | "goalkeeper"> {
  const saved = read();
  return {
    name: saved?.name || firstName(savedCustomer()?.name ?? ""),
    goalkeeper: saved?.goalkeeper ?? false,
  };
}

/** O envio que ficou sem resposta, para a pessoa repetir. */
export const pendingReply = (token: string): Reply | null =>
  read()?.lists[token]?.pending ?? null;

/** Guarda o que vai ser enviado e devolve o corpo, com a senha deste aparelho. */
export function startReply({ token, endsAt }: Racha, reply: Reply): AttendanceInput {
  const { name, goalkeeper } = reply;
  const previous = read();
  const deviceId = previous?.deviceId ?? crypto.randomUUID();
  const saved = { deviceId, name, goalkeeper, lists: previous?.lists ?? {} };
  writeList(saved, token, { answer: saved.lists[token]?.answer, pending: reply, endsAt });
  return { deviceId, ...reply };
}

/** O servidor recusou: não há mais o que repetir. */
export function dropReply({ token, endsAt }: Racha): void {
  const saved = read();
  if (saved) writeList(saved, token, { answer: saved.lists[token]?.answer, endsAt });
}

/** A resposta chegou, e esta é a lista já com ela. */
export function finishReply({ attendanceId, racha }: AttendanceReceipt): void {
  const { token, endsAt } = racha;
  const saved = read();
  const pending = saved?.lists[token]?.pending;
  if (saved && pending) writeList(saved, token, { answer: { ...pending, id: attendanceId }, endsAt });
}

/**
 * A resposta desta pessoa, como está na lista: o nome gravado pode não ser igual ao digitado.
 * `"removed"` se ela confirmou e quem organiza tirou.
 */
export function currentAnswer({ token, confirmed, waitlist }: Racha): Answer | "removed" | null {
  const answer = read()?.lists[token]?.answer;
  if (!answer) return null;
  if (!answer.going) return { ...answer, place: null };
  const line = [...confirmed, ...waitlist];
  const place = line.findIndex(({ id }) => id === answer.id);
  return place < 0 ? "removed" : { ...answer, ...line[place], place };
}
