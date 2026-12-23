import type { Booking } from "@racha/contracts";
import { useSyncExternalStore } from "react";
import { isApiError } from "@/lib/api";
import { changeBooking, refreshAgenda } from "./data";

/*
 * Recusar e cancelar não têm volta no servidor, porque o horário já pode ser de outro. Por
 * isso o envio espera alguns segundos, e "Desfazer" só desiste de enviar.
 *
 * Sair da tela nesse tempo (trocar de aplicativo, bloquear o celular, fechar a página) envia
 * na hora: quem recusou e foi embora espera que esteja recusado. O que não chegou fica
 * anotado no aparelho, só com o ID e a hora da reserva, e a agenda pergunta na volta.
 */

export const UNDO_MS = 6_000;

export interface Release {
  bookingId: string;
  startsAt: number;
  to: "recusada" | "cancelada";
  /** `waiting` ainda dá para desfazer. */
  state: "waiting" | "sending" | "failed";
  /** Motivo da falha. Ausente no que sobrou de outra visita. */
  error?: unknown;
}

const PREFIX = "racha:agenda:envios:v1:";

let accountId = "";
let releases: readonly Release[] = [];
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();

function update(next: readonly Release[]) {
  releases = next;
  try {
    const kept = next.map(({ bookingId, startsAt, to }) => ({ bookingId, startsAt, to }));
    if (kept.length > 0) window.localStorage.setItem(PREFIX + accountId, JSON.stringify(kept));
    else window.localStorage.removeItem(PREFIX + accountId);
  } catch {
    // Sem armazenamento, vale enquanto a página estiver aberta.
  }
  listeners.forEach((listener) => listener());
}

const patch = (bookingId: string, change: Partial<Release>) =>
  update(releases.map((item) => (item.bookingId === bookingId ? { ...item, ...change } : item)));

const find = (bookingId: string) => releases.find((item) => item.bookingId === bookingId);

/** Recusa ou cancela daqui a alguns segundos. */
export function release({ id, startsAt }: Booking, to: Release["to"]): void {
  update([
    ...releases.filter(({ bookingId }) => bookingId !== id),
    { bookingId: id, startsAt, to, state: "waiting" },
  ]);
  timers.set(id, setTimeout(() => void sendRelease(id), UNDO_MS));
}

/** Esquece a recusa: a reserva continua como estava. */
export function forgetRelease(bookingId: string): void {
  clearTimeout(timers.get(bookingId));
  timers.delete(bookingId);
  update(releases.filter((item) => item.bookingId !== bookingId));
}

/** Envia agora, sem esperar o tempo de desfazer. */
export async function sendRelease(bookingId: string): Promise<void> {
  const item = find(bookingId);
  if (!item || item.state === "sending") return;
  clearTimeout(timers.get(bookingId));
  patch(bookingId, { state: "sending", error: undefined });
  try {
    await changeBooking(bookingId, { status: item.to });
    forgetRelease(bookingId);
  } catch (error) {
    // Venceu ou o cliente cancelou antes: o horário já está livre, e a tela foi atualizada.
    if (isApiError(error, "request_expired", "invalid_transition", "not_found")) {
      forgetRelease(bookingId);
    } else {
      patch(bookingId, { state: "failed", error });
    }
  }
}

/**
 * Ao sair da tela. `keepalive` termina de enviar mesmo com a página fechada, o que o cliente
 * da API não faz. Se a página continuar viva, o resultado aparece na volta.
 */
function sendBeforeLeaving(): void {
  for (const { bookingId, to, state } of releases) {
    if (state !== "waiting") continue;
    clearTimeout(timers.get(bookingId));
    patch(bookingId, { state: "sending" });
    fetch(`/api/bookings/${bookingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: to }),
      keepalive: true,
    }).then(
      async ({ ok, status }) => {
        // 404 e 409: a reserva já tinha mudado. Em todos os casos, vale o que a API disser.
        if (!ok && status !== 404 && status !== 409) return patch(bookingId, { state: "failed" });
        await refreshAgenda().catch(() => {});
        forgetRelease(bookingId);
      },
      () => patch(bookingId, { state: "failed" }),
    );
  }
}

/** Liga a saída da tela e traz o que ficou sem enviar na visita anterior desta conta. */
export function startReleases(account: string): () => void {
  if (accountId !== account) {
    accountId = account;
    releases = [];
  }
  try {
    const saved = JSON.parse(window.localStorage.getItem(PREFIX + account) ?? "[]") as Release[];
    const missing = saved.filter(({ bookingId }) => !find(bookingId));
    if (missing.length > 0) {
      update([...releases, ...missing.map((item) => ({ ...item, state: "failed" as const }))]);
    }
  } catch {
    // Anotação ilegível: a agenda mostra a situação de verdade.
  }
  const onHide = () => document.visibilityState === "hidden" && sendBeforeLeaving();
  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("pagehide", sendBeforeLeaving);
  return () => {
    document.removeEventListener("visibilitychange", onHide);
    window.removeEventListener("pagehide", sendBeforeLeaving);
    // Foi para outra tela do painel: o aviso com "Desfazer" não está mais à vista.
    sendBeforeLeaving();
  };
}

const NONE: readonly Release[] = [];

export const useReleases = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => releases,
    () => NONE,
  );
