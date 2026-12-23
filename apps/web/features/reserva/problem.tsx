import { WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isApiError, messageOf } from "@/lib/api";

/** Tela inteira para quando não há o que mostrar. */
export function Problem({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 pb-24 text-center">
      <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance">{title}</h1>
      {children}
    </main>
  );
}

/** Não carregou, mas pode carregar: sem internet ou fora do ar. */
export function LoadProblem({
  error,
  isLoading,
  onRetry,
}: {
  error: unknown;
  isLoading: boolean;
  onRetry: () => void;
}) {
  const isConnection = isApiError(error, "offline", "timeout");
  return (
    <Problem title={isConnection ? "A internet não ajudou" : "Fora do ar no momento"}>
      {isConnection && <WifiOff aria-hidden="true" className="-order-1 size-8 text-muted-foreground" />}
      <p className="text-lg text-balance text-muted-foreground">
        {isConnection ? "Confira a conexão e tente de novo." : messageOf(error)}
      </p>
      <Button size="lg" loading={isLoading} onClick={onRetry}>
        {isLoading ? "Tentando…" : "Tentar de novo"}
      </Button>
    </Problem>
  );
}
