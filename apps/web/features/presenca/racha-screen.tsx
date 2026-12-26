"use client";

import type { Racha } from "@racha/contracts";
import { addDays, formatDate, formatTimeRange, utcToLocal } from "@racha/core";
import { cn } from "cn";
import { useRouter } from "next/navigation";
import { useEffect, useReducer, useRef, useState, useTransition } from "react";
import useSWR from "swr";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { idInPath, useAddress } from "@/features/reserva/address";
import { RETRY } from "@/features/reserva/availability";
import { DawnNote } from "@/features/reserva/dawn-note";
import { dayLabel, shortDayLabel } from "@/features/reserva/labels";
import { LoadProblem, Problem } from "@/features/reserva/problem";
import { api, isApiError } from "@/lib/api";
import { SITE_NAME } from "@/lib/site";
import { currentAnswer } from "./device";
import { leaveDrawList } from "./draw-list";
import { Editor } from "./editor";
import { inviteUrl } from "./messages";
import { bookingTokenOf } from "./organizer";
import { PlayerNote } from "./player-note";
import { RachaHeader } from "./racha-header";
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
  const { arena, confirmed, startsAt, endsAt, cancelled } = racha;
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

  // Na volta da edição, a tela abre na lista, onde a pessoa estava.
  const list = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (mode !== "edited") return;
    list.current?.focus({ preventScroll: true });
    list.current?.scrollIntoView({ block: "center" });
  }, [mode]);

  if (!isOpen) return <Closed racha={racha} ownId={answer?.id} />;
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
  // Quem organiza abriu a lista e ainda não tem mais ninguém nela: falta chamar o grupo.
  const isInviting = !!bookingToken && confirmed.every(({ id }) => id === answer?.id);
  const onEdit = bookingToken ? () => setMode("editing") : undefined;
  return (
    <main className="flex flex-1 flex-col gap-6">
      <RachaHeader racha={racha} />
      {isInviting && <CallGroup racha={racha} headingRef={list} onEdit={onEdit} />}
      <Reply
        racha={racha}
        answer={answer}
        wasRemoved={saved === "removed"}
        isMain={!isInviting}
        onChange={(racha) => {
          onChange(racha);
          readAnswer();
        }}
        onReload={onReload}
      />
      {isStale && (
        <Alert title="Não deu para atualizar agora">A lista abaixo pode ter mudado.</Alert>
      )}
      <Lineup
        racha={racha}
        ownId={answer?.id}
        isOpen
        headingRef={isInviting ? undefined : list}
        onEdit={isInviting ? undefined : onEdit}
      />
      {!isInviting && <Draw racha={racha} />}
      <section>
        <h2 className="type-title break-words">{arena.name}</h2>
        <p className="mt-1 text-muted-foreground">Veja onde fica e reserve o próximo jogo.</p>
        <a
          href={arenaHref(racha, 7)}
          className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-3 w-full")}
        >
          Ver a página da quadra
        </a>
      </section>
    </main>
  );
}

/** Para quem organiza, com a lista ainda vazia: é o convite que faz ela encher. */
function CallGroup({
  racha,
  headingRef,
  onEdit,
}: {
  racha: Racha;
  headingRef: React.Ref<HTMLHeadingElement>;
  onEdit: (() => void) | undefined;
}) {
  return (
    <section>
      <h2 ref={headingRef} tabIndex={-1} className="type-title outline-none">
        Mande o link no grupo
      </h2>
      <p className="mt-1 text-muted-foreground">
        Com {MIN_TO_DRAW} confirmados, dá para sortear os times por aqui.
      </p>
      <a
        href={inviteUrl(racha, racha.token)}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(buttonVariants({ size: "lg" }), "mt-3 w-full")}
      >
        Mandar no WhatsApp
      </a>
      <Button variant="link" className="mt-1" onClick={onEdit}>
        Mudar o número de vagas
      </Button>
    </section>
  );
}

/** O jogo que não dá mais para responder, com o próximo passo. */
function Closed({ racha, ownId }: { racha: Racha; ownId?: string }) {
  const { arena, cancelled, courtName, startsAt } = racha;
  const day = dayLabel(utcToLocal(startsAt).date);
  return (
    <main className="flex flex-1 flex-col gap-6 pt-6 pb-10">
      <section role="status">
        {cancelled && <Badge variant="destructive">Jogo cancelado</Badge>}
        <h1 className={cn("type-display", cancelled && "mt-3")}>
          {!cancelled
            ? "Esse jogo já aconteceu"
            : `Não vai ter racha${day === "hoje" || day === "amanhã" ? ` ${day}` : ""}`}
        </h1>
        <p className="mt-2">
          {cancelled ? "A quadra não está mais reservada neste horário." : "Bora marcar o próximo?"}
        </p>
      </section>
      <section aria-label="Quando e onde">
        <p className="font-semibold">
          {shortDayLabel(startsAt)}, {formatTimeRange(racha)}
        </p>
        <DawnNote startsAt={startsAt} />
        <p className="break-words">
          {courtName} · {arena.name}
        </p>
      </section>
      <a
        href={arenaHref(racha, cancelled ? 0 : 7)}
        className={cn(buttonVariants({ variant: cancelled ? "outline" : "default", size: "lg" }))}
      >
        {cancelled ? "Ver outros horários" : "Reservar o próximo"}
      </a>
      <Lineup racha={racha} ownId={ownId} isOpen={false} />
    </main>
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

/** Quem vai e quem espera, na ordem em que cada um confirmou. */
function Lineup({
  racha: { confirmed, waitlist, declinedCount },
  ownId,
  isOpen,
  headingRef,
  onEdit,
}: {
  racha: Racha;
  /** A resposta de quem abriu a página. */
  ownId?: string;
  /** Se ainda dá para responder. */
  isOpen: boolean;
  headingRef?: React.Ref<HTMLHeadingElement>;
  /** Só para quem organiza. */
  onEdit?: () => void;
}) {
  const isInLine = waitlist.some(({ id }) => id === ownId);
  // O topo já diz que ninguém confirmou.
  if (isOpen && confirmed.length === 0 && declinedCount === 0) return null;
  return (
    <section aria-label="Lista de presença" className="flex flex-col gap-6">
      {(confirmed.length > 0 || !isOpen) && (
        <div>
          <div className="flex items-center justify-between gap-3">
            <h2 ref={headingRef} tabIndex={-1} className="type-title outline-none">
              {isOpen ? "Quem vai" : "Quem confirmou"}
            </h2>
            {onEdit && (
              <Button variant="link" onClick={onEdit}>
                Editar a lista
              </Button>
            )}
          </div>
          {confirmed.length > 0 ? (
            <Names players={confirmed} ownId={ownId} />
          ) : (
            <p className="mt-1 text-muted-foreground">Ninguém confirmou.</p>
          )}
        </div>
      )}
      {waitlist.length > 0 && (
        // Quem está na fila quer ver primeiro quem falta sair.
        <div className={cn(isInLine && "order-first")}>
          <h2 className="type-title">Fila de espera</h2>
          {isOpen && !isInLine && (
            <p className="mt-1 text-muted-foreground">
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
    <ol className="mt-1">
      {players.map(({ id, name, goalkeeper }, index) => (
        <li key={id} className="flex h-11 items-center gap-3 border-b border-divider">
          <span className="min-w-6 shrink-0 text-muted-foreground">{index + 1}</span>
          <span className={cn("min-w-0 flex-1 truncate", id === ownId && "font-semibold")}>
            {name}
          </span>
          <PlayerNote isOwn={id === ownId} goalkeeper={goalkeeper} />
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
    <section className="grid gap-3">
      <div>
        <h2 className="type-title">Times</h2>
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
      <p>
        Foram muitos acessos seguidos nesta rede. A lista aparece aqui sozinha.
      </p>
    </Problem>
  );
}

function UnknownRacha() {
  return (
    <Problem title="Lista não encontrada">
      <p>
        Confira se o link está inteiro ou peça de novo no grupo.
      </p>
    </Problem>
  );
}

/** Mesmos lugares da tela pronta. Também é o que aparece antes de o JavaScript chegar. */
function RachaSkeleton() {
  return (
    <main role="status" aria-label="Carregando a lista de presença" className="flex-1">
      <div className="-mx-4 grid h-48 content-start gap-3 bg-primary px-4 pt-6">
        <div className="h-8 w-2/5 rounded-sm bg-primary-hover" />
        <div className="h-5 w-4/5 rounded-sm bg-primary-hover" />
        <div className="h-5 w-1/2 rounded-sm bg-primary-hover" />
        <div className="h-4 rounded-sm bg-primary-hover" />
      </div>
      <div className="mt-14 h-14 rounded-lg bg-muted" />
      <div className="mt-28 grid gap-1">
        {[100, 100, 80, 55, 30].map((opacity, i) => (
          <div key={i} className="h-10 rounded-sm bg-muted" style={{ opacity: `${opacity}%` }} />
        ))}
      </div>
    </main>
  );
}
