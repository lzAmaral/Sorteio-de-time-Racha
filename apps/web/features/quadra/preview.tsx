"use client";

import type { Arena } from "@racha/contracts";
import {
  addDays,
  availableStarts,
  bookingPriceCents,
  unpricedOpeningHours,
  utcToLocal,
} from "@racha/core";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { api, isApiError, messageOf } from "@/lib/api";
import { ArenaPage, BookingSummary } from "./arena-page";
import type { BookingChoice, Start } from "./arena-page";
import { PanelGate, usePanel } from "./panel";
import { ShareLink } from "./share-link";
import { pendingSteps } from "./steps";

/** Duas semanas mostram qualquer diferença entre os dias. A página de verdade vai mais longe. */
const PREVIEW_DAYS = 14;

export function PreviewScreen() {
  return (
    <PanelGate>
      {({ arena }) => (arena && arena.courts.length > 0 ? <Preview arena={arena} /> : <GoToSetup />)}
    </PanelGate>
  );
}

/** Sem quadra cadastrada não há o que mostrar. */
function GoToSetup() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/painel/cadastro?passo=horarios");
  }, [router]);
  return null;
}

function Preview({ arena }: { arena: Arena }) {
  const [now] = useState(() => Date.now());
  const today = utcToLocal(now).date;
  const days = useMemo(
    () => Array.from({ length: PREVIEW_DAYS }, (_, i) => addDays(today, i)),
    [today],
  );
  const [choice, setChoice] = useState<BookingChoice>(() => {
    const courtId = arena.courts[0]!.id;
    const first = { courtId, durationMinutes: 60 as const, startsAt: null };
    // Hoje pode estar fechada ou já ter acabado.
    const date = days.find((date) => startsFor(arena, { ...first, date }, now).length > 0);
    return { ...first, date: date ?? today };
  });
  const starts = useMemo(() => startsFor(arena, choice, now), [arena, choice, now]);
  const [isPublished, setPublished] = useState(false);

  if (isPublished) return <Published arena={arena} />;
  return (
    <>
      <div className="sticky top-0 z-20 -mx-4 flex h-13 items-center gap-1 bg-selected px-2 text-selected-foreground">
        <Link
          href="/painel/cadastro"
          aria-label="Voltar ao cadastro"
          className="grid size-11 place-items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-selected-foreground"
        >
          <ArrowLeft aria-hidden="true" className="size-5" />
        </Link>
        <p className="font-medium">
          {arena.publishedAt === null ? "Prévia: só você está vendo" : "Prévia, sem as reservas feitas"}
        </p>
      </div>
      <main className="flex-1 pt-5 pb-8">
        <ArenaPage
          arena={arena}
          today={today}
          days={days}
          choice={choice}
          onChange={(change) => setChoice((current) => ({ ...current, startsAt: null, ...change }))}
          starts={starts}
          emptyMessage={emptyMessage(arena, choice)}
        />
      </main>
      <PublishBar
        arena={arena}
        today={today}
        start={starts.find(({ startsAt }) => startsAt === choice.startsAt)}
        onPublished={() => setPublished(true)}
      />
    </>
  );
}

function PublishBar({
  arena,
  today,
  start,
  onPublished,
}: {
  arena: Arena;
  today: string;
  start: Start | undefined;
  onPublished: () => void;
}) {
  const router = useRouter();
  const { setArena, reload } = usePanel();
  const [isPublishing, setPublishing] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [pending] = pendingSteps(arena);

  async function publish() {
    setPublishing(true);
    setFailure(undefined);
    try {
      const published = await api("POST /api/arenas/:id/publish", { params: { id: arena.id } });
      onPublished();
      await setArena(published);
    } catch (error) {
      if (isApiError(error, "subscription_required")) return router.push("/painel/assinatura");
      // O cadastro mudou em outro aparelho: com o de agora, o botão leva ao que falta.
      if (isApiError(error, "arena_incomplete")) reload();
      setFailure(error);
      setPublishing(false);
    }
  }

  return (
    <ActionBar className="flex-wrap">
      {failure !== undefined && <Alert variant="destructive">{messageOf(failure)}</Alert>}
      {/* Em uma linha só dele: ao lado de "Publicar", o valor parece o preço de publicar. */}
      {start && (
        <div className="flex w-full items-center justify-between gap-3">
          <p className="text-muted-foreground">O cliente paga</p>
          <div className="text-right">
            <BookingSummary start={start} today={today} />
          </div>
        </div>
      )}
      {pending ? (
        <Link
          href={`/painel/cadastro?passo=${pending}`}
          className={buttonVariants({ size: "lg", className: "w-full" })}
        >
          Completar cadastro
        </Link>
      ) : arena.publishedAt !== null ? (
        <a
          href={`/q/${arena.slug}`}
          className={buttonVariants({ size: "lg", className: "w-full" })}
        >
          Abrir a página
        </a>
      ) : (
        <Button size="lg" className="w-full" loading={isPublishing} onClick={publish}>
          {isPublishing ? "Publicando…" : "Publicar"}
        </Button>
      )}
    </ActionBar>
  );
}

function Published({ arena }: { arena: Arena }) {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <main className="flex flex-1 flex-col justify-center gap-6 pb-16">
      <div>
        <h1 className="text-3xl leading-tight font-semibold tracking-tight">
          Sua página está no ar
        </h1>
        <p className="mt-2 text-lg text-muted-foreground">
          Mande o link para os seus clientes e coloque no perfil do Instagram.
        </p>
      </div>
      <ShareLink arena={arena} />
      <Link href="/painel" className={buttonVariants({ variant: "ghost", size: "lg" })}>
        Ir para o início
      </Link>
    </main>
  );
}

/** Inícios livres com preço, pelas mesmas regras do servidor. Ainda não há reserva nenhuma. */
function startsFor(arena: Arena, choice: Omit<BookingChoice, "startsAt">, now: number): Start[] {
  const { date, courtId, durationMinutes } = choice;
  const court = arena.courts.find(({ id }) => id === courtId) ?? arena.courts[0]!;
  // Sem preço completo, o servidor recusaria a reserva.
  if (unpricedOpeningHours(court.openingHours, court.priceRules).length > 0) return [];
  return availableStarts({
    openingHours: court.openingHours,
    busy: [],
    date,
    durationMinutes,
    now,
    minLeadMinutes: arena.minLeadMinutes,
  }).map((start) => ({
    ...start,
    priceCents: bookingPriceCents({
      priceRules: court.priceRules,
      startsAt: start.startsAt,
      durationMinutes,
    }),
  }));
}

function emptyMessage(arena: Arena, { courtId }: BookingChoice): string {
  const court = arena.courts.find(({ id }) => id === courtId);
  return court && unpricedOpeningHours(court.openingHours, court.priceRules).length > 0
    ? "Os horários aparecem depois que você informar o preço."
    : "Nenhum horário livre neste dia.";
}
