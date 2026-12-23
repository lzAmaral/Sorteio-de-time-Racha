import type { AttendanceInput, Racha } from "@racha/contracts";
import { firstName, placeInLine } from "@racha/core";
import { savedCustomer } from "@/features/reserva/device";

/*
 * O que este aparelho sabe das listas em que respondeu. A lista não diz qual resposta é de
 * quem, então é daqui que a tela tira "você está confirmado".
 *
 * `deviceId` funciona como senha: quem o tem troca a resposta. Só sai daqui no corpo do envio.
 */

export type Reply = Pick<AttendanceInput, "name" | "going"> & { goalkeeper: boolean };

/** A resposta que está na lista. */
export interface Answer extends Reply {
  /** Posição na fila, a partir de zero, ou nulo para quem não vai. */
  place: number | null;
}

interface SavedList {
  answer?: Answer;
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
export function finishReply(racha: Racha): void {
  const { token, endsAt } = racha;
  const saved = read();
  const { pending, answer } = saved?.lists[token] ?? {};
  if (saved && pending) {
    const place = findPlace(racha, { place: null, ...answer, ...pending });
    writeList(saved, token, { answer: { ...pending, place }, endsAt });
  }
}

/** A resposta desta pessoa, com a posição de agora. Nulo se não há, ou se saiu da lista. */
export function currentAnswer(racha: Racha): Answer | null {
  const answer = read()?.lists[racha.token]?.answer;
  if (!answer) return null;
  const place = findPlace(racha, answer);
  return answer.going && place === null ? null : { ...answer, place };
}

/** Guarda a posição de agora: a próxima procura parte dela. */
export function savePlace(racha: Racha): void {
  const saved = read();
  const list = saved?.lists[racha.token];
  const answer = currentAnswer(racha);
  if (saved && list?.answer && answer && list.answer.place !== answer.place) {
    writeList(saved, racha.token, { ...list, answer });
  }
}

const findPlace = ({ confirmed, waitlist }: Racha, { going, name, place }: Answer) =>
  going ? placeInLine([...confirmed, ...waitlist], name, place ?? undefined) : null;
