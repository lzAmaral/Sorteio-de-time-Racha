"use client";

import type { Arena } from "@racha/contracts";
import {
  addDays,
  availableStarts,
  bookingPriceCents,
  courtDay,
  formatCents,
  unpricedOpeningHours,
  utcToLocal,
} from "@racha/core";
import { cn } from "cn";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { api, isApiError, messageOf } from "@/lib/api";
import { ArenaPage, fittingDuration, NoSlots } from "./arena-page";
import type { BookingChoice, Duration, OpenDay, Start } from "./arena-page";
import { PanelGate, usePanel } from "./panel";
import { Published } from "./published";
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
    const date = days.find((date) => dayFor(arena, { courtId, date }, now).starts.length > 0);
    return { ...first, date: date ?? today };
  });
  const day = useMemo(() => dayFor(arena, choice, now), [arena, choice, now]);
  const minutes = fittingDuration(choice, day);
  const start =
    minutes === null
      ? undefined
      : startsFor(arena, choice, minutes, now).find(({ startsAt }) => startsAt === choice.startsAt);
  const [isPublished, setPublished] = useState(false);

  if (isPublished) return <Published arena={arena} />;
  return (
    <>
      <div className="sticky top-0 z-20 -mx-4 flex min-h-11 items-center gap-3 bg-selected px-4 text-selected-foreground">
        <p className="min-w-0 flex-1 font-semibold">
          {arena.publishedAt === null ? "Prévia: só você está vendo" : "Prévia, sem as reservas feitas"}
        </p>
        <Link
          href="/painel"
          aria-label="Sair da prévia"
          className="-mr-2 flex h-11 min-w-11 shrink-0 items-center justify-center rounded-lg px-2 font-semibold outline-none focus-visible:ring-2 focus-visible:ring-selected-foreground focus-visible:ring-inset"
        >
          Sair
        </Link>
      </div>
      <main className="flex-1">
        <ArenaPage
          arena={arena}
          today={today}
          days={days}
          choice={choice}
          onChange={(change) => setChoice((current) => ({ ...current, startsAt: null, ...change }))}
          day={day}
          empty={<NoSlots title={emptyTitle(arena, choice)} />}
        />
      </main>
      <PublishBar arena={arena} start={start} onPublished={() => setPublished(true)} />
    </>
  );
}

function PublishBar({
  arena,
  start,
  onPublished,
}: {
  arena: Arena;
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
      if (isApiError(error, "subscription_required")) return router.push("/painel/assinatura?publicar");
      // O cadastro mudou em outro aparelho: com o de agora, o botão leva ao que falta.
      if (isApiError(error, "arena_incomplete")) reload();
      setFailure(error);
      setPublishing(false);
    }
  }

  return (
    <ActionBar className="flex-wrap">
      {failure !== undefined && (
        <Alert variant="destructive" title="A página não foi publicada">
          {messageOf(failure)}
        </Alert>
      )}
      <p aria-live="polite" className="w-full text-center text-muted-foreground empty:absolute">
        {start && `Aqui o cliente pagaria ${formatCents(start.priceCents)}.`}
      </p>
      <Link href="/painel/cadastro" className={cn(buttonVariants({ size: "lg", variant: "outline" }))}>
        Editar
      </Link>
      {pending ? (
        <Link href={`/painel/cadastro?passo=${pending}`} className={MAIN_ACTION}>
          Completar cadastro
        </Link>
      ) : arena.publishedAt !== null ? (
        <a href={`/q/${arena.slug}`} className={MAIN_ACTION}>
          Abrir a página
        </a>
      ) : (
        <Button size="lg" className="flex-1" loading={isPublishing} onClick={publish}>
          {isPublishing ? "Publicando…" : "Publicar"}
        </Button>
      )}
    </ActionBar>
  );
}

const MAIN_ACTION = buttonVariants({ size: "lg", className: "flex-1" });

type CourtAndDate = Pick<BookingChoice, "date" | "courtId">;

const courtOf = (arena: Arena, { courtId }: Pick<BookingChoice, "courtId">) =>
  arena.courts.find(({ id }) => id === courtId) ?? arena.courts[0]!;

/** O dia como a API devolveria, sem nenhuma reserva. */
function dayFor(arena: Arena, choice: CourtAndDate, now: number): OpenDay {
  const { openingHours } = courtOf(arena, choice);
  return {
    open: courtDay({ openingHours, busy: [], date: choice.date }).open,
    starts: startsFor(arena, choice, 60, now),
    bookableFrom: now + arena.minLeadMinutes * 60_000,
  };
}

/** Inícios livres com preço, pelas mesmas regras do servidor. */
function startsFor(
  arena: Arena,
  { date, courtId }: CourtAndDate,
  durationMinutes: Duration,
  now: number,
): Start[] {
  const court = courtOf(arena, { courtId });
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

function emptyTitle(arena: Arena, choice: BookingChoice): string {
  const court = courtOf(arena, choice);
  return unpricedOpeningHours(court.openingHours, court.priceRules).length > 0
    ? "Os horários aparecem depois que você informar o preço"
    : "Nenhum horário livre neste dia";
}
