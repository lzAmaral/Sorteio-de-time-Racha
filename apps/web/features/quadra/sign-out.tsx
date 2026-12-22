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
        <Alert variant="destructive" className="absolute inset-x-4 top-16 z-30 w-auto">
          {error}
        </Alert>
      )}
      <Button variant="ghost" className="-mr-3" loading={isLeaving} onClick={leave}>
        Sair
      </Button>
    </>
  );
}

/** Saída de quem escolheu a conta errada do Google, antes de a quadra existir. */
export function SwitchAccount() {
  const { panel } = usePanel();
  const { leave, isLeaving, error } = useSignOut();
  return (
    <div className="mt-6 text-sm text-muted-foreground">
      <p className="break-words">
        Conta: {panel?.account.email}{" "}
        <button
          type="button"
          disabled={isLeaving}
          onClick={leave}
          className="relative font-medium text-link underline underline-offset-4 after:absolute after:-inset-x-3 after:-inset-y-3.5"
        >
          {isLeaving ? "Saindo…" : "Trocar"}
        </button>
      </p>
      {error && (
        <Alert variant="destructive" className="mt-3">
          {error}
        </Alert>
      )}
    </div>
  );
}
