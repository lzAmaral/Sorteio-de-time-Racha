import type { Arena } from "@racha/contracts";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { usePanel } from "@/features/quadra/panel";
import { Published } from "@/features/quadra/published";
import { pendingSteps, STEP_NAME } from "@/features/quadra/steps";
import { api, isApiError, messageOf } from "@/lib/api";
import { formatDay } from "./format";
import { clearOrders } from "./orders";

/**
 * Pagamento confirmado e o próximo passo. Quem tocou em "Publicar" e foi mandado para cá já
 * disse o que quer: com `autoPublish`, a página é publicada sem pedir de novo.
 */
export function Paid({
  arena,
  paidUntil,
  autoPublish,
}: {
  arena: Arena;
  paidUntil: number;
  autoPublish: boolean;
}) {
  const { setArena, reload } = usePanel();
  const [isPublished, setPublished] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [wasPaused] = useState(
    () => arena.publishedAt !== null && (arena.paidUntil ?? 0) <= Date.now(),
  );
  const missing = pendingSteps(arena);
  const isDraft = arena.publishedAt === null;
  // Já começa publicando, para o botão não aparecer solto por um instante.
  const [isPublishing, setPublishing] = useState(autoPublish && isDraft && missing.length === 0);
  const hasStarted = useRef(false);

  async function publish() {
    setPublishing(true);
    setFailure(undefined);
    try {
      const published = await api("POST /api/arenas/:id/publish", { params: { id: arena.id } });
      setPublished(true);
      await setArena(published);
    } catch (error) {
      // O cadastro mudou em outro aparelho, ou a sessão acabou: o painel de agora resolve.
      if (isApiError(error, "arena_incomplete", "unauthenticated")) reload();
      setFailure(error);
    }
    setPublishing(false);
  }

  useEffect(() => {
    if (hasStarted.current) return;
    hasStarted.current = true;
    window.scrollTo(0, 0);
    clearOrders(arena.id);
    void setArena({ ...arena, paidUntil });
    if (isPublishing) void publish();
  });

  if (isPublished) return <Published arena={arena} paidUntil={formatDay(paidUntil)} />;
  const main = buttonVariants({ size: "lg", className: "flex-1" });
  return (
    <>
      <main className="flex-1 pt-6 pb-8">
        <div role="status">
          <Badge variant="success">Pagamento confirmado</Badge>
          <h1 className="mt-3 type-display">
            Mensalidade paga até {formatDay(paidUntil)}
          </h1>
          {wasPaused && <p className="mt-1">Sua página voltou a receber pedidos.</p>}
        </div>
        {isDraft && missing.length > 0 && (
          <p className="mt-1">
            Para publicar a página, falta completar:{" "}
            <strong>
              {new Intl.ListFormat("pt-BR").format(missing.map((step) => STEP_NAME[step]))}
            </strong>
            .
          </p>
        )}
      </main>
      <ActionBar className="flex-wrap">
        {!isDraft ? (
          <Link href="/painel" className={main}>
            Ir para a agenda
          </Link>
        ) : missing.length > 0 ? (
          <Link href={`/painel/cadastro?passo=${missing[0]}`} className={main}>
            Completar cadastro
          </Link>
        ) : (
          <>
            {failure !== undefined && (
              <Alert variant="destructive" title="A página ainda não foi publicada">
                {messageOf(failure)}
              </Alert>
            )}
            <Button size="lg" className="flex-1" loading={isPublishing} onClick={publish}>
              {isPublishing ? "Publicando sua página…" : "Publicar minha página"}
            </Button>
          </>
        )}
      </ActionBar>
    </>
  );
}
