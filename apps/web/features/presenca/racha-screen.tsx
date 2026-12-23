"use client";

import type { Racha } from "@racha/contracts";
import { addDays, formatDate, formatTimeRange, utcToLocal } from "@racha/core";
import { cn } from "cn";
import { Ban, Flag, Hand, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useReducer, useRef, useState, useTransition } from "react";
import useSWR from "swr";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { idInPath, useAddress } from "@/features/reserva/address";
import { RETRY } from "@/features/reserva/availability";
import { BookingFacts } from "@/features/reserva/booking-facts";
import { LoadProblem, Problem } from "@/features/reserva/problem";
import { api, isApiError } from "@/lib/api";
import { SITE_NAME } from "@/lib/site";
import { currentAnswer } from "./device";
import { leaveDrawList } from "./draw-list";
import { Editor } from "./editor";
import { bookingTokenOf } from "./organizer";
import { Reply } from "./reply";

/** De quanto em quanto tempo buscar as respostas dos outros, com a tela aberta. */
const REFRESH_MS = 15_000;

/** Com menos gente que isto, o sorteio não abre. */
const MIN_TO_DRAW = 4;

/** A lista de presença para quem recebeu o link no grupo, `/r/:token`. */
export function RachaScreen() {
  const address = useAddress();
  if (!address) return <RachaSkeleton />;
  const token = idInPath(address);
  return token ? <RachaByToken key={token} token={token} /> : <UnknownRacha />;
}

function RachaByToken({ token }: { token: string }) {
  const { data, error, isValidating, mutate } = useSWR<Racha, unknown>(
    ["racha", token],
    () => api("GET /api/public/rachas/:token", { params: { token } }),
    {
      shouldRetryOnError: RETRY.shouldRetryOnError,
      refreshInterval: (racha) =>
        racha && !racha.cancelled && racha.endsAt > Date.now() ? REFRESH_MS : 0,
    },
  );

  if (!data) {
    if (isApiError(error, "not_found", "invalid_input")) return <UnknownRacha />;
    if (isApiError(error, "rate_limited")) return <TooManyVisits />;
    return error ? (
      <LoadProblem error={error} isLoading={isValidating} onRetry={() => void mutate()} />
    ) : (
      <RachaSkeleton />
    );
  }
  return (
    <RachaView
      racha={data}
      isStale={!!error}
      onChange={(racha) => void mutate(racha, { revalidate: false })}
      onReload={() => void mutate()}
    />
  );
}

function RachaView({
  racha,
  isStale,
  onChange,
  onReload,
}: {
  racha: Racha;
  /** A última atualização falhou. */
  isStale: boolean;
  onChange: (racha: Racha) => void;
  onReload: () => void;
}) {
  const { arena, courtName, startsAt, endsAt, cancelled } = racha;
  const isOver = useHasPassed(endsAt);
  const isOpen = !cancelled && !isOver;
  // Fica no aparelho, e não na lista: a mesma lista pode chegar de novo com a resposta dada.
  const saved = currentAnswer(racha);
  const answer = saved === "removed" ? null : saved;
  const [, readAnswer] = useReducer((count: number) => count + 1, 0);
  const [bookingToken] = useState(() => bookingTokenOf(racha.token));
  const [mode, setMode] = useState<"opened" | "editing" | "edited">("opened");

  const { date } = utcToLocal(startsAt);
  useEffect(() => {
    document.title = `Racha de ${formatDate(date)} — ${SITE_NAME}`;
  }, [date]);

  const facts = (
    <BookingFacts startsAt={startsAt} endsAt={endsAt} courtName={courtName}>
      <p className="break-words text-muted-foreground">{arena.name}</p>
    </BookingFacts>
  );
  if (!isOpen) {
    return (
      <main className="grid flex-1 grid-cols-1 content-start gap-6 pt-5 pb-10">
        <Closed racha={racha} />
        {facts}
        <Lineup racha={racha} ownId={answer?.id} isOpen={false} />
      </main>
    );
  }
  if (bookingToken && mode === "editing") {
    return (
      <Editor
        racha={racha}
        bookingToken={bookingToken}
        ownId={answer?.id}
        onSaved={(racha) => {
          onChange(racha);
          setMode("edited");
        }}
        onBack={() => setMode("edited")}
        onReload={onReload}
      />
    );
  }
  return (
    <main className="grid flex-1 grid-cols-1 content-start gap-6 pt-5 pb-10">
      <div className="grid grid-cols-1 gap-2">
        <h1 className="text-2xl leading-tight font-semibold tracking-tight">Vai ter racha</h1>
        {facts}
      </div>
      <div className="grid grid-cols-1 gap-4">
        <Count racha={racha} />
        <Reply
          racha={racha}
          answer={answer}
          wasRemoved={saved === "removed"}
          onChange={(racha) => {
            onChange(racha);
            readAnswer();
          }}
          onReload={onReload}
        />
      </div>
      {isStale && (
        <Alert>Não deu para atualizar agora. A lista abaixo pode ter mudado.</Alert>
      )}
      <Lineup
        racha={racha}
        ownId={answer?.id}
        isOpen
        hasFocus={mode === "edited"}
        onEdit={bookingToken ? () => setMode("editing") : undefined}
      />
      <Draw racha={racha} />
      <section className="grid grid-cols-1 gap-3 border-t pt-5 leading-snug">
        <div>
          <h2 className="font-semibold break-words">{arena.name}</h2>
          <p className="mt-1 text-muted-foreground">
            Veja onde fica e reserve o próximo jogo.
          </p>
        </div>
        <a
          href={arenaHref(racha, 7)}
          className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
        >
          Ver a página da quadra
        </a>
      </section>
    </main>
  );
}

/** O jogo que não dá mais para responder, com o próximo passo. */
function Closed({ racha }: { racha: Racha }) {
  const { cancelled } = racha;
  const Icon = cancelled ? Ban : Flag;
  return (
    <div className="grid gap-3">
      <section
        role="status"
        className={`flex gap-3 rounded-lg px-4 py-4 ${cancelled ? "bg-destructive-bg text-destructive" : "bg-muted"}`}
      >
        <Icon aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
        <div className="min-w-0 leading-snug">
          <h1 className="text-xl leading-tight font-semibold">
            {cancelled ? "Jogo cancelado" : "Esse jogo já aconteceu"}
          </h1>
          <p className="mt-1">
            {cancelled
              ? "A quadra não está mais reservada neste horário."
              : "Bora marcar o próximo?"}
          </p>
        </div>
      </section>
      <a href={arenaHref(racha, cancelled ? 0 : 7)} className={buttonVariants({ size: "lg" })}>
        {cancelled ? "Ver outros horários" : "Reservar o próximo"}
      </a>
    </div>
  );
}

/** Até as 6h, a madrugada ainda é a noite do dia anterior na agenda da quadra. */
const DAWN_MS = 6 * 60 * 60_000;

/** A página da quadra, aberta no mesmo dia da semana e com a mesma duração deste jogo. */
function arenaHref({ arena, startsAt, endsAt }: Racha, daysLater: number): string {
  const minutes = (endsAt - startsAt) / 60_000;
  const search = new URLSearchParams({
    utm_source: "whatsapp",
    dia: addDays(utcToLocal(startsAt - DAWN_MS).date, daysLater),
    ...(minutes !== 60 && { duracao: String(minutes) }),
  });
  return `/q/${arena.slug}?${search}`;
}

function Count({ racha: { confirmed, maxPlayers } }: { racha: Racha }) {
  const going = confirmed.length;
  const free = maxPlayers - going;
  return (
    <div>
      <p className="flex items-baseline justify-between gap-3 tabular-nums">
        <span>
          <strong className="text-2xl leading-none font-semibold">{going}</strong>{" "}
          {going === 1 ? "confirmado" : "confirmados"}
        </span>
        <span className="font-medium">
          {free > 0 ? `${free} ${free === 1 ? "vaga" : "vagas"}` : "Lista cheia"}
        </span>
      </p>
      <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-border">
        <div
          className="h-full rounded-full bg-selected transition-[width]"
          style={{ width: `${(going / maxPlayers) * 100}%` }}
        />
      </div>
    </div>
  );
}

/** Quem vai e quem espera, na ordem em que cada um confirmou. */
function Lineup({
  racha: { confirmed, waitlist, declinedCount },
  ownId,
  isOpen,
  hasFocus = false,
  onEdit,
}: {
  racha: Racha;
  /** A resposta de quem abriu a página. */
  ownId?: string;
  /** Se ainda dá para responder. */
  isOpen: boolean;
  /** Na volta da edição, a tela abre aqui, onde a pessoa estava. */
  hasFocus?: boolean;
  /** Só para quem organiza. */
  onEdit?: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!hasFocus) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "center" });
  }, [hasFocus]);
  return (
    <section aria-label="Lista de presença" className="grid grid-cols-1 gap-5 border-t pt-5">
      <div>
        <div className="flex items-center justify-between gap-3">
          <h2 ref={heading} tabIndex={-1} className="font-semibold outline-none">
            {isOpen ? "Quem vai" : "Quem confirmou"}
          </h2>
          {onEdit && (
            <Button variant="outline" onClick={onEdit}>
              <Pencil /> Editar a lista
            </Button>
          )}
        </div>
        {confirmed.length > 0 ? (
          <Names players={confirmed} ownId={ownId} />
        ) : (
          <p className="mt-1 text-muted-foreground">
            {isOpen ? "Ninguém confirmou ainda." : "Ninguém confirmou."}
          </p>
        )}
      </div>
      {waitlist.length > 0 && (
        <div>
          <h2 className="font-semibold">Fila de espera</h2>
          {isOpen && (
            <p className="mt-1 leading-snug text-muted-foreground">
              Quando alguém sai, entra o primeiro da fila.
            </p>
          )}
          <Names players={waitlist} ownId={ownId} />
        </div>
      )}
      {isOpen && declinedCount > 0 && (
        <p className="text-muted-foreground">
          {declinedCount === 1 ? "1 pessoa não vai." : `${declinedCount} pessoas não vão.`}
        </p>
      )}
    </section>
  );
}

function Names({ players, ownId }: { players: Racha["confirmed"]; ownId?: string }) {
  return (
    <ol className="mt-1 divide-y">
      {players.map(({ id, name, goalkeeper }, index) => (
        <li key={id} className="flex min-h-11 items-center gap-3 py-1.5 leading-snug">
          <span className="w-5 shrink-0 text-right text-muted-foreground tabular-nums">
            {index + 1}
          </span>
          <span className={`min-w-0 flex-1 wrap-anywhere ${id === ownId ? "font-semibold" : ""}`}>
            {name}
            {id === ownId && <span className="font-normal text-muted-foreground"> (você)</span>}
          </span>
          {goalkeeper && (
            <Badge variant="outline">
              <Hand /> goleiro
            </Badge>
          )}
        </li>
      ))}
    </ol>
  );
}

/** Leva os confirmados para o sorteio, com os goleiros e a fila de espera. */
function Draw({ racha }: { racha: Racha }) {
  const router = useRouter();
  const [isOpening, startOpening] = useTransition();
  const canDraw = racha.confirmed.length >= MIN_TO_DRAW;
  // Na beira da quadra a internet falha: com o sorteio já baixado, o botão abre sem ela.
  useEffect(() => {
    if (canDraw) router.prefetch("/");
  }, [canDraw, router]);
  return (
    <section className="grid gap-3 border-t pt-5 leading-snug">
      <div>
        <h2 className="font-semibold">Times</h2>
        <p className="mt-1 text-muted-foreground">
          {canDraw
            ? "Quem organiza sorteia na hora do jogo. A lista já vai pronta, com os goleiros."
            : `Com ${MIN_TO_DRAW} confirmados, dá para sortear os times por aqui.`}
        </p>
      </div>
      {canDraw && (
        <Button
          variant="outline"
          size="lg"
          loading={isOpening}
          onClick={() => {
            const { token, confirmed, waitlist, arena, startsAt } = racha;
            const day = formatDate(utcToLocal(startsAt).date);
            const title = `Racha de ${day}, ${formatTimeRange(racha)}, ${arena.name}`;
            leaveDrawList({ token, title, confirmed, waitlist });
            // Sem recarregar: esta tela fica até o sorteio estar pronto, já com a lista.
            startOpening(() => router.push("/"));
          }}
        >
          {isOpening ? "Abrindo o sorteio…" : "Sortear os times"}
        </Button>
      )}
    </section>
  );
}

/** Maior espera de um `setTimeout`. Um jogo daqui a dois meses passa dela. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/** Vira verdadeiro na hora, com a tela aberta. */
function useHasPassed(instant: number): boolean {
  const [hasPassed, setPassed] = useState(() => instant <= Date.now());
  useEffect(() => {
    const wait = instant - Date.now();
    setPassed(wait <= 0);
    if (wait <= 0 || wait > MAX_TIMEOUT_MS) return;
    const timer = setTimeout(() => setPassed(true), wait);
    return () => clearTimeout(timer);
  }, [instant]);
  return hasPassed;
}

/** O limite é por rede: um grupo inteiro no mesmo Wi-Fi pode chegar nele. */
function TooManyVisits() {
  return (
    <Problem title="Espere um minuto">
      <p className="text-lg text-balance text-muted-foreground">
        Foram muitos acessos seguidos nesta rede. A lista aparece aqui sozinha.
      </p>
    </Problem>
  );
}

function UnknownRacha() {
  return (
    <Problem title="Lista não encontrada">
      <p className="text-lg text-balance text-muted-foreground">
        Confira se o link está inteiro ou peça de novo no grupo.
      </p>
    </Problem>
  );
}

/** Mesmos lugares da tela pronta. Também é o que aparece antes de o JavaScript chegar. */
function RachaSkeleton() {
  const block = "animate-pulse rounded-lg bg-muted";
  return (
    <main
      role="status"
      aria-label="Carregando a lista de presença"
      className="grid flex-1 content-start gap-6 pt-5"
    >
      <div className={`h-[142px] ${block}`} />
      <div className="grid gap-4">
        <div className={`h-12 ${block}`} />
        <div className={`h-32 ${block}`} />
      </div>
      <div className={`h-60 ${block}`} />
    </main>
  );
}
