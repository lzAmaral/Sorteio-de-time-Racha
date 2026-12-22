import type { Arena } from "@racha/contracts";
import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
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
  return (
    <main className="flex flex-1 flex-col justify-center gap-6 pb-16">
      <div role="status">
        <CircleCheck aria-hidden="true" className="size-12 text-success" />
        <h1 className="mt-4 text-3xl leading-tight font-semibold tracking-tight">
          Pagamento confirmado
        </h1>
        <p className="mt-2 text-lg text-muted-foreground">
          Mensalidade paga até{" "}
          <span className="font-medium text-foreground tabular-nums">{formatDay(paidUntil)}</span>.
          {wasPaused && " Sua página voltou a receber pedidos."}
        </p>
      </div>
      {!isDraft ? (
        <Link href="/painel" className={buttonVariants({ size: "lg" })}>
          Ir para o início
        </Link>
      ) : missing.length > 0 ? (
        <div className="grid gap-3">
          <p>
            Para publicar a página, falta completar:{" "}
            <span className="font-medium">
              {new Intl.ListFormat("pt-BR").format(missing.map((step) => STEP_NAME[step]))}
            </span>
            .
          </p>
          <Link
            href={`/painel/cadastro?passo=${missing[0]}`}
            className={buttonVariants({ size: "lg" })}
          >
            Completar cadastro
          </Link>
        </div>
      ) : (
        <div className="grid gap-3">
          {failure !== undefined && (
            <Alert variant="destructive">
              A página ainda não foi publicada. {messageOf(failure)}
            </Alert>
          )}
          <Button size="lg" loading={isPublishing} onClick={publish}>
            {isPublishing ? "Publicando sua página…" : "Publicar minha página"}
          </Button>
        </div>
      )}
    </main>
  );
}
