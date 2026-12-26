import { useState } from "react";
import { useSWRConfig } from "swr";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { signOut } from "@/features/conta/session";
import { messageOf } from "@/lib/api";
import { clearDrafts } from "./drafts";
import { usePanel } from "./panel";

/** Sai da conta e apaga deste aparelho o que ela tinha digitado. */
function useSignOut() {
  const { mutate } = useSWRConfig();
  const [isLeaving, setLeaving] = useState(false);
  const [error, setError] = useState<string>();

  async function leave() {
    setLeaving(true);
    setError(undefined);
    try {
      await signOut();
      clearDrafts();
      // Busca de novo e recebe 401: a entrada aparece no lugar.
      await mutate(() => true, undefined, { revalidate: true });
    } catch (error) {
      setError(messageOf(error));
      setLeaving(false);
    }
  }

  return { leave, isLeaving, error };
}

export function SignOutButton() {
  const { leave, isLeaving, error } = useSignOut();
  return (
    <>
      {error && (
        <Alert
          variant="destructive"
          title="Você ainda não saiu"
          className="absolute inset-x-4 top-16 z-30 w-auto"
        >
          {error}
        </Alert>
      )}
      <Button variant="link" className="min-w-11" disabled={isLeaving} onClick={leave}>
        {isLeaving ? "Saindo…" : "Sair"}
      </Button>
    </>
  );
}

/** De quem é a conta, com a saída: "Sair" no resumo, "Trocar" para quem errou a conta do Google. */
export function AccountLine({ action }: { action: "Sair" | "Trocar" }) {
  const { panel } = usePanel();
  const { leave, isLeaving, error } = useSignOut();
  return (
    <div className="mt-6 grid gap-3">
      <div className="flex items-center gap-3">
        <p className="min-w-0 wrap-anywhere text-muted-foreground">Conta: {panel?.account.email}</p>
        <Button variant="link" className="my-0 min-w-11" disabled={isLeaving} onClick={leave}>
          {isLeaving ? "Saindo…" : action}
        </Button>
      </div>
      {error && (
        <Alert variant="destructive" title="Você ainda não saiu">
          {error}
        </Alert>
      )}
    </div>
  );
}
