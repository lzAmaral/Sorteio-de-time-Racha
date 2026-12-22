import type { Account } from "@racha/contracts";
import { ApiError, isApiError, send } from "@/lib/api";

/*
 * As três rotas do better-auth que a tela usa. O cliente dele ficou de fora: seriam mais
 * alguns KB para montar as mesmas requisições.
 */

/** Conta de quem entrou. Sem sessão, lança `unauthenticated`, como as rotas do contrato. */
export async function getAccount(): Promise<Account> {
  const session = (await send("GET", "/api/auth/get-session")) as { user?: Account } | null;
  if (!session?.user) {
    throw new ApiError("unauthenticated", "Entre na sua conta para continuar.");
  }
  const { id, name, email } = session.user;
  return { id, name, email };
}

/** Leva ao Google e volta para esta mesma tela. Só retorna se falhar, lançando `ApiError`. */
export async function signInWithGoogle(): Promise<void> {
  const here = currentPath();
  const { url } = (await send("POST", "/api/auth/sign-in/social", {
    body: { provider: "google", callbackURL: here, errorCallbackURL: here },
  })) as { url?: string };
  if (!url) throw new ApiError("unexpected", "Não deu para abrir o Google. Tente de novo.");
  window.location.assign(url);
}

export async function signOut(): Promise<void> {
  try {
    await send("POST", "/api/auth/sign-out", { body: {} });
  } catch (error) {
    // Sessão que já acabou é o resultado que a pessoa queria.
    if (!isApiError(error, "unauthenticated")) throw error;
  }
}

/** Esta tela, sem o `error` que o better-auth deixa na volta. */
function currentPath(): string {
  const params = new URLSearchParams(window.location.search);
  params.delete("error");
  params.delete("error_description");
  const search = params.toString();
  return window.location.pathname + (search && `?${search}`);
}

/**
 * Lê e apaga da URL o motivo de a pessoa ter voltado do Google sem entrar. Apagar evita que
 * o aviso reapareça ao recarregar.
 */
export function takeSignInError(): { message: string; isFailure: boolean } | null {
  const error = new URLSearchParams(window.location.search).get("error");
  if (!error) return null;
  window.history.replaceState(window.history.state, "", currentPath());
  // Desistir no Google não é defeito, e não aparece como um.
  return error === "access_denied"
    ? { message: "Você voltou do Google sem escolher a conta.", isFailure: false }
    : { message: "Não deu para entrar com o Google. Tente de novo.", isFailure: true };
}

/**
 * Se a página abriu dentro de outro aplicativo (WhatsApp, Instagram, Facebook), em que o
 * Google bloqueia o login. No iPhone, só o navegador de verdade escreve "Safari/"; o site
 * instalado na tela de início também não escreve, mas nele o login funciona.
 */
export function isInAppBrowser(): boolean {
  const { userAgent } = navigator;
  if (/\b(?:WhatsApp|Instagram|FBA[NV]|FB_IAB|TikTok|musical_ly|Line)\b|; wv\)/.test(userAgent)) {
    return true;
  }
  const isInstalled = window.matchMedia("(display-mode: standalone)").matches;
  return /iPhone|iPad|iPod/.test(userAgent) && !userAgent.includes("Safari/") && !isInstalled;
}
