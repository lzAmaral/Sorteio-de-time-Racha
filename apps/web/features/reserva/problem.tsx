import { Button } from "@/components/ui/button";
import { isApiError, messageOf } from "@/lib/api";

/** Tela inteira para quando não há o que mostrar. */
export function Problem({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <main className="grid flex-1 content-start gap-4 pt-24 pb-16">
      <h1 className="type-display">{title}</h1>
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
      <p>
        {isConnection ? "Confira a conexão e tente de novo." : messageOf(error)}
      </p>
      <Button size="lg" loading={isLoading} onClick={onRetry}>
        {isLoading ? "Tentando…" : "Tentar de novo"}
      </Button>
    </Problem>
  );
}
