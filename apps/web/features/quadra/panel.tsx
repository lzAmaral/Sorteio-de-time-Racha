"use client";

import type { Account, Arena } from "@racha/contracts";
import useSWR from "swr";
import { getAccount } from "@/features/conta/session";
import { SignIn } from "@/features/conta/sign-in";
import { LoadProblem } from "@/features/reserva/problem";
import { api, isApiError } from "@/lib/api";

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
    return <SignIn problem={error.code === "not_implemented" ? error.message : undefined} />;
  }
  if (error) return <LoadProblem error={error} isLoading={isLoading} onRetry={reload} />;
  return <PanelSkeleton />;
}

/** Os lugares da tela, em cal, enquanto a conta e a quadra chegam. */
export function PanelSkeleton() {
  return (
    <div role="status" aria-label="Carregando" className="grid gap-3 pt-8">
      <div className="h-9 w-3/5 rounded-sm bg-muted" />
      <div className="mb-3 h-6 w-4/5 rounded-sm bg-muted" />
      {[100, 100, 80, 55, 30].map((opacity, i) => (
        <div key={i} className="h-14 rounded-lg bg-muted" style={{ opacity: `${opacity}%` }} />
      ))}
    </div>
  );
}
