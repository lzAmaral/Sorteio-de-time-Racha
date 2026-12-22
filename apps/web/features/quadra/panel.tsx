"use client";

import type { Account, Arena } from "@racha/contracts";
import { WifiOff } from "lucide-react";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { getAccount } from "@/features/conta/session";
import { SignIn } from "@/features/conta/sign-in";
import { api, isApiError, messageOf } from "@/lib/api";
import { BrandHeader } from "./brand-header";

export interface Panel {
  account: Account;
  /** A quadra da conta, ou `null` se ainda não cadastrou. */
  arena: Arena | null;
}

/** A API aceita mais de uma por conta, mas nenhuma tela cria a segunda. */
async function loadPanel(): Promise<Panel> {
  const list = api("GET /api/arenas");
  // As duas saem juntas, mas o erro que vale é o da conta: só ele diz se o login existe.
  list.catch(() => {});
  const account = await getAccount();
  const [first] = (await list).arenas;
  return {
    account,
    arena: first ? await api("GET /api/arenas/:id", { params: { id: first.id } }) : null,
  };
}

/** Conta e quadra, os mesmos em todas as telas do painel. */
export function usePanel() {
  const { data, error, isValidating, mutate } = useSWR<Panel, unknown>("painel", loadPanel, {
    revalidateOnFocus: false,
    // O botão de tentar de novo está na tela; insistir sozinho só gasta o 4G.
    shouldRetryOnError: false,
  });
  return {
    panel: data,
    error,
    isLoading: isValidating,
    reload: () => void mutate(),
    /** Guarda a quadra que a API acabou de devolver, sem buscar de novo. */
    setArena: (arena: Arena) =>
      mutate((current) => current && { ...current, arena }, { revalidate: false }),
  };
}

/**
 * Só mostra a tela para quem entrou na conta. Sem sessão, a entrada aparece no lugar dela, e
 * a pessoa volta para o mesmo endereço.
 */
export function PanelGate({
  keepWhenSignedOut = false,
  children,
}: {
  /** Mantém a tela aberta se a sessão acabar: ela tem o que a pessoa digitou. */
  keepWhenSignedOut?: boolean;
  children: (panel: Panel) => React.ReactNode;
}) {
  const { panel, error, isLoading, reload } = usePanel();
  const signedOut = isApiError(error, "unauthenticated", "not_implemented");

  if (panel && (keepWhenSignedOut || !signedOut)) return children(panel);
  if (signedOut) {
    return (
      <>
        <BrandHeader />
        <SignIn problem={error.code === "not_implemented" ? error.message : undefined} />
      </>
    );
  }
  if (error) {
    return (
      <>
        <BrandHeader />
        <main className="flex flex-1 flex-col items-center justify-center gap-4 pb-24 text-center">
          <WifiOff aria-hidden="true" className="size-8 text-muted-foreground" />
          <p className="text-lg text-balance">{messageOf(error)}</p>
          <Button size="lg" loading={isLoading} onClick={reload}>
            {isLoading ? "Tentando…" : "Tentar de novo"}
          </Button>
        </main>
      </>
    );
  }
  return <PanelSkeleton />;
}

/** Ocupa a tela enquanto carrega, com o topo já no lugar. */
export function PanelSkeleton() {
  return (
    <>
      <BrandHeader />
      <div role="status" aria-label="Carregando" className="grid gap-4 pt-2">
        <div className="h-8 w-3/5 animate-pulse rounded-lg bg-muted" />
        <div className="h-5 w-4/5 animate-pulse rounded-lg bg-muted" />
        <div className="mt-2 h-11 animate-pulse rounded-lg bg-muted" />
        <div className="h-11 animate-pulse rounded-lg bg-muted" />
      </div>
    </>
  );
}
