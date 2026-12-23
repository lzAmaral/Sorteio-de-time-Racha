import { useMemo, useSyncExternalStore } from "react";

/*
 * O site é estático: o Worker entrega o mesmo HTML para qualquer `/q/:slug` e
 * `/reserva/:token`, e o que vem depois da barra só o navegador sabe. Estas telas leem o
 * endereço por aqui, e não pelo roteador do Next, que não conhece essas rotas.
 */

const CHANGED = "racha:endereco";
/** `pageshow`: a volta do navegador pode trazer a página pronta da memória. */
const EVENTS = ["popstate", "pageshow", CHANGED];

function subscribe(listener: () => void) {
  for (const name of EVENTS) window.addEventListener(name, listener);
  return () => {
    for (const name of EVENTS) window.removeEventListener(name, listener);
  };
}

/** O endereço aberto, ou nulo no HTML gerado pelo build. */
export function useAddress(): URL | null {
  const href = useSyncExternalStore(
    subscribe,
    () => window.location.href,
    () => null,
  );
  return useMemo(() => (href === null ? null : new URL(href)), [href]);
}

/** O que vem depois da primeira parte do caminho: `/q/arena-do-ze` → "arena-do-ze". */
export const idInPath = ({ pathname }: URL): string => pathname.split("/")[2] ?? "";

/**
 * Muda só os parâmetros informados; nulo tira. Nunca ponha dado pessoal aqui: o endereço
 * fica no histórico e vai junto quando a pessoa compartilha a página.
 */
export function changeSearch(
  changes: Record<string, string | null>,
  mode: "push" | "replace" = "replace",
): void {
  const url = new URL(window.location.href);
  for (const [name, value] of Object.entries(changes)) {
    if (value === null) url.searchParams.delete(name);
    else url.searchParams.set(name, value);
  }
  if (url.href === window.location.href) return;
  if (mode === "push") window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
  window.dispatchEvent(new Event(CHANGED));
}
