"use client";

import type { BookingByLink } from "@racha/contracts";
import { formatCents, formatTimeRange, utcToLocal } from "@racha/core";
import { cn } from "cn";
import { ClockIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { BackLink } from "@/components/ui/back-link";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Invite } from "@/features/presenca/invite";
import { api, isApiError, messageOf } from "@/lib/api";
import { idInPath, useAddress } from "./address";
import { RETRY } from "./availability";
import { DawnNote } from "./dawn-note";
import {
  clearHandoff,
  markNotified,
  readHandoff,
  refreshSavedBooking,
  savedBooking,
} from "./device";
import { deadlineLabel, shortDayLabel } from "./labels";
import { questionMessage, refundMessage, requestMessage } from "./messages";
import { PixPayment } from "./pix-payment";
import { LoadProblem, Problem } from "./problem";
import { CancellationPolicy } from "./request-form";

/** De quanto em quanto tempo conferir se a quadra respondeu, com a tela aberta. */
const WAITING_REFRESH_MS = 30_000;

/** A reserva para quem tem o link, `/reserva/:token`. */
export function BookingScreen() {
  const address = useAddress();
  if (!address) return <BookingSkeleton />;
  const token = idInPath(address);
  return token ? <BookingByToken key={token} token={token} /> : <UnknownBooking />;
}

function BookingByToken({ token }: { token: string }) {
  // Quem acabou de pedir já traz a reserva: a tela abre sem esperar a rede.
  const [handoff] = useState(() => readHandoff(token));
  useEffect(clearHandoff, []);

  const {
    data: booking,
    error,
    isValidating,
    mutate,
  } = useSWR<BookingByLink, unknown>(
    ["reserva", token],
    () => api("GET /api/public/bookings/:token", { params: { token } }),
    {
      ...RETRY,
      fallbackData: handoff?.booking,
      revalidateOnMount: !handoff,
      // O `latest` do SWR não conta o `fallbackData`: sem isto, quem acabou de pedir não
      // veria a confirmação chegar.
      refreshInterval: (latest) =>
        (latest ?? handoff?.booking)?.status === "solicitada" ? WAITING_REFRESH_MS : 0,
    },
  );

  // O prazo acaba com a tela aberta: confere na hora, sem esperar a próxima rodada.
  const deadline = booking?.status === "solicitada" ? booking.expiresAt : null;
  useEffect(() => {
    if (deadline === null) return;
    const timer = setTimeout(() => void mutate(), Math.max(0, deadline - Date.now()) + 1000);
    return () => clearTimeout(timer);
  }, [deadline, mutate]);

  useEffect(() => {
    if (booking) refreshSavedBooking(booking);
  }, [booking]);

  if (!booking) {
    if (isApiError(error, "not_found", "invalid_input")) return <UnknownBooking />;
    return error ? (
      <LoadProblem error={error} isLoading={isValidating} onRetry={() => void mutate()} />
    ) : (
      <BookingSkeleton />
    );
  }
  return (
    <Booking
      booking={booking}
      expectedPriceCents={handoff?.expectedPriceCents ?? booking.priceCents}
      isStale={!!error}
      onChange={(booking) => void mutate(booking, { revalidate: false })}
      onReload={() => void mutate()}
    />
  );
}

function Booking({
  booking,
  expectedPriceCents,
  isStale,
  onChange,
  onReload,
}: {
  booking: BookingByLink;
  expectedPriceCents: number;
  /** A última atualização falhou. */
  isStale: boolean;
  onChange: (booking: BookingByLink) => void;
  onReload: () => void;
}) {
  const { arena, status, startsAt, endsAt, priceCents, paid, pix, rachaToken } = booking;
  const [isCancelling, setCancelling] = useState(false);
  const isWaiting = status === "solicitada";
  const isActive = isWaiting || status === "confirmada";
  const isOver = !isActive && status !== "concluida";
  return (
    // Quem tem o próximo passo o prende embaixo, com `order-last`. Com a pergunta de cancelar
    // aberta ele some: um botão azul ali pareceria a resposta.
    <main
      className={cn(
        "flex flex-1 flex-col gap-8 pb-10 has-data-[slot=action-bar]:pb-0",
        isCancelling && "*:data-[slot=action-bar]:hidden",
      )}
    >
      <div className="grid grid-cols-1 gap-6">
        <BackLink
          className="-mb-5 justify-self-start"
          nativeButton={false}
          role="link"
          render={<a href={`/q/${arena.slug}`} />}
        >
          Página da quadra
        </BackLink>
        <Situation booking={booking} />
        {isStale && (
          <Alert title="Não deu para atualizar agora">
            Esta é a última situação que chegou aqui.
          </Alert>
        )}
        {isActive && priceCents !== expectedPriceCents && (
          <Alert title="A quadra mudou o valor">
            Enquanto você reservava, era {formatCents(expectedPriceCents)}. O valor certo é{" "}
            {formatCents(priceCents)}.
          </Alert>
        )}
      </div>
      {isWaiting && <NotifyArena booking={booking} />}
      {isOver && <NextStep booking={booking} />}
      {isActive && !paid && <PixPayment pix={pix} priceCents={priceCents} isWaiting={isWaiting} />}
      {(status === "concluida" || (isActive && paid)) && (
        <Price priceCents={priceCents} paid={paid} />
      )}
      {status === "confirmada" && (rachaToken ? endsAt : startsAt) > Date.now() && (
        <Invite
          booking={booking}
          isMain={paid || !pix}
          onCreated={(rachaToken) => onChange({ ...booking, rachaToken })}
          onFailed={onReload}
        />
      )}
      {status === "concluida" && (
        <a href={`/q/${arena.slug}`} className={buttonVariants({ size: "lg" })}>
          Reservar de novo
        </a>
      )}
      {isActive && <KeepLink />}
      {isActive && startsAt > Date.now() && (
        <Cancel
          booking={booking}
          isAsking={isCancelling}
          onAskingChange={setCancelling}
          onCancelled={onChange}
          onFailed={onReload}
        />
      )}
    </main>
  );
}

const SITUATIONS: Record<
  Exclude<BookingByLink["status"], "solicitada">,
  { badge: "success" | "destructive"; label: string }
> = {
  confirmada: { badge: "success", label: "Reserva confirmada" },
  concluida: { badge: "success", label: "Reserva concluída" },
  recusada: { badge: "destructive", label: "A quadra recusou o pedido" },
  expirada: { badge: "destructive", label: "O pedido venceu" },
  cancelada: { badge: "destructive", label: "Reserva cancelada" },
};

/**
 * Primeira coisa da tela: em que pé está. Em letra grande vai o que importa agora: o prazo, o
 * horário garantido ou o aviso de que não há reserva.
 */
function Situation({ booking }: { booking: BookingByLink }) {
  const { status, startsAt, expiresAt } = booking;
  if (status === "solicitada") {
    return (
      <>
        <section
          role="status"
          className="rounded-lg border border-dashed border-pending bg-pending-bg p-4 text-pending"
        >
          <p className="flex items-center gap-2 font-semibold">
            <ClockIcon aria-hidden="true" className="size-5 shrink-0" />
            Esperando a quadra confirmar
          </p>
          <h1 className="mt-2 type-display">
            {expiresAt === null ? "Horário guardado" : `Guardado até ${deadlineLabel(expiresAt)}`}
          </h1>
          <p className="mt-1">
            {expiresAt === null
              ? "Ninguém mais consegue reservar este horário."
              : "Sem resposta até lá, o pedido vence."}
          </p>
        </section>
        <WhenAndWhere booking={booking} />
      </>
    );
  }
  const { badge, label } = SITUATIONS[status];
  const isKept = status === "confirmada" || status === "concluida";
  return (
    <>
      <section role="status">
        <Badge variant={badge}>{label}</Badge>
        <h1 className="mt-3 type-display text-balance">
          {isKept
            ? formatTimeRange(booking)
            : status === "cancelada"
              ? "O horário voltou a ficar livre"
              : "Você não tem reserva neste horário"}
        </h1>
        {isKept ? (
          <>
            <p className="mt-1 break-words">{shortDayLabel(startsAt)} · {placeOf(booking)}</p>
            <DawnNote startsAt={startsAt} />
            {booking.arena.address && (
              <p className="break-words text-muted-foreground">{booking.arena.address}</p>
            )}
            <p className="mt-2">
              {status === "confirmada" ? "O horário é seu." : "Esse jogo já aconteceu."}
            </p>
          </>
        ) : (
          status === "expirada" && (
            <p className="mt-2">
              A quadra não respondeu{expiresAt !== null && ` até ${deadlineLabel(expiresAt)}`}.
            </p>
          )
        )}
      </section>
      {!isKept && <WhenAndWhere booking={booking} />}
      {status === "confirmada" && (
        <a
          href={questionMessage(booking)}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonVariants({ variant: "link" }), "-mt-5 justify-self-start")}
        >
          Falar com a quadra
        </a>
      )}
    </>
  );
}

const placeOf = ({ courtName, arena }: BookingByLink) => `${courtName} · ${arena.name}`;

/** O horário pedido, quando a letra grande diz outra coisa. */
function WhenAndWhere({ booking }: { booking: BookingByLink }) {
  const { arena, startsAt, priceCents, status } = booking;
  const isWaiting = status === "solicitada";
  return (
    <section aria-label="Quando e onde">
      <p className="type-title">{formatTimeRange(booking)}</p>
      <p className="break-words">{shortDayLabel(startsAt)} · {placeOf(booking)}</p>
      <DawnNote startsAt={startsAt} />
      {isWaiting ? (
        arena.address && <p className="break-words text-muted-foreground">{arena.address}</p>
      ) : (
        <p>{formatCents(priceCents)}</p>
      )}
    </section>
  );
}

function Price({ priceCents, paid }: Pick<BookingByLink, "priceCents" | "paid">) {
  return (
    <section
      aria-label="Valor"
      className="flex items-center justify-between gap-4 rounded-lg bg-muted p-4"
    >
      <p className="type-title">{formatCents(priceCents)}</p>
      {paid && (
        <Badge variant="success" size="sm">
          Pago
        </Badge>
      )}
    </section>
  );
}

/** O dono só fica sabendo por esta mensagem: é o passo que falta logo depois de pedir. */
function NotifyArena({ booking }: { booking: BookingByLink }) {
  const [isNotified, setNotified] = useState(() => savedBooking(booking.token)?.notified ?? false);
  return (
    <>
      <section>
        <h2 className="type-title">{isNotified ? "Mandou a mensagem?" : "Falta avisar a quadra"}</h2>
        <p className="mt-1">
          {isNotified
            ? "Agora é só esperar. Esta tela atualiza sozinha."
            : "É pela sua mensagem que ela fica sabendo do pedido. A mensagem já vai pronta."}
        </p>
      </section>
      <ActionBar className="order-last">
        <a
          href={requestMessage(booking)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            markNotified(booking.token);
            setNotified(true);
          }}
          className={cn(
            buttonVariants({ variant: isNotified ? "outline" : "default", size: "lg" }),
            "flex-1",
          )}
        >
          {isNotified ? "Avisar de novo" : "Avisar no WhatsApp"}
        </a>
      </ActionBar>
    </>
  );
}

const REASONS: Partial<Record<BookingByLink["status"], string>> = {
  recusada: "o pedido foi recusado",
  expirada: "o pedido venceu sem confirmação",
  cancelada: "a reserva foi cancelada",
};

/** Sem reserva: escolher outro horário e, para quem já pagou, como resolver. */
function NextStep({ booking }: { booking: BookingByLink }) {
  const { arena, status, startsAt, endsAt, paid, priceCents } = booking;
  const isCancelled = status === "cancelada";
  const minutes = (endsAt - startsAt) / 60_000;
  const search = new URLSearchParams({
    dia: utcToLocal(startsAt).date,
    ...(minutes !== 60 && { duracao: String(minutes) }),
  });
  const again = (
    <a
      href={`/q/${arena.slug}?${search}`}
      className={cn(buttonVariants({ variant: paid ? "outline" : "default", size: "lg" }))}
    >
      Escolher outro horário
    </a>
  );
  const refund = (
    <section className="grid gap-3">
      <div>
        <h2 className="type-title">{paid ? "Você já pagou" : "Já fez o Pix?"}</h2>
        <p className={cn("mt-1", !paid && "text-muted-foreground")}>
          {isCancelled
            ? "O dinheiro está com a quadra. Mande o comprovante e combine a devolução."
            : `Os ${formatCents(priceCents)} estão com a quadra. Mande o comprovante e peça para ela manter o horário ou devolver o valor. Não pague outra vez antes da resposta.`}
        </p>
      </div>
      <a
        href={refundMessage(
          booking,
          REASONS[status] ?? "",
          isCancelled
            ? "Como fica a devolução do valor?"
            : "Vocês conseguem manter o horário ou devolver o valor?",
        )}
        target="_blank"
        rel="noopener noreferrer"
        className={
          paid
            ? buttonVariants({ size: "lg" })
            : cn(buttonVariants({ variant: "link" }), "justify-self-start")
        }
      >
        Falar com a quadra
      </a>
    </section>
  );
  // Com o dinheiro lá, resolver isso vem antes de reservar de novo.
  return paid ? (
    <>
      {refund}
      {again}
    </>
  ) : (
    <>
      {again}
      {refund}
    </>
  );
}

/** O link é a única chave da reserva: quem perde não acompanha, e quem recebe pode cancelar. */
function KeepLink() {
  const url = window.location.origin + window.location.pathname;
  const canShare = typeof navigator.share === "function";
  return (
    <section>
      <h2 className="type-title">O link desta página é só seu</h2>
      <p className="mt-1 text-muted-foreground">
        Guarde para acompanhar a reserva. Não mande no grupo: quem abre também pode cancelar.
      </p>
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-5">
        <CopyButton variant="link" text={url}>
          Copiar para mim
        </CopyButton>
        {canShare && (
          <Button
            variant="link"
            // Pelo próprio celular, e não por um link do WhatsApp: o endereço da reserva é
            // secreto e não passa por outro site. Desistir de compartilhar não é erro.
            onClick={() => void navigator.share({ url }).catch(() => {})}
          >
            Mandar para mim
          </Button>
        )}
      </div>
    </section>
  );
}

/**
 * Cancelar, com a confirmação no próprio lugar. É raro e não pode falhar por falta de sinal
 * para baixar uma folha, então não depende de nada além do que a tela já tem.
 */
function Cancel({
  booking,
  isAsking,
  onAskingChange,
  onCancelled,
  onFailed,
}: {
  booking: BookingByLink;
  isAsking: boolean;
  onAskingChange: (isAsking: boolean) => void;
  onCancelled: (booking: BookingByLink) => void;
  /** A situação pode ter mudado: a tela confere. */
  onFailed: () => void;
}) {
  const [isLoading, setLoading] = useState(false);
  const [failure, setFailure] = useState<string>();
  const question = useRef<HTMLHeadingElement>(null);
  const { arena, status, token, paid } = booking;
  const isConfirmed = status === "confirmada";
  const what = isConfirmed ? "reserva" : "pedido";

  useEffect(() => {
    if (!isAsking) return;
    question.current?.focus({ preventScroll: true });
    question.current?.parentElement?.scrollIntoView({ block: "nearest" });
  }, [isAsking]);

  async function cancel() {
    setLoading(true);
    setFailure(undefined);
    try {
      onCancelled(await api("POST /api/public/bookings/:token/cancel", { params: { token } }));
      onAskingChange(false);
      window.scrollTo(0, 0);
    } catch (error) {
      setFailure(messageOf(error));
      setLoading(false);
      if (isApiError(error, "invalid_transition")) onFailed();
    }
  }

  const policy = arena.cancellationPolicy && <CancellationPolicy text={arena.cancellationPolicy} />;
  if (!isAsking) {
    return (
      <section className="grid gap-3">
        <div className="grid gap-1 text-muted-foreground">
          <h2 className="type-title text-foreground">Não vai dar?</h2>
          {policy}
        </div>
        <Button
          variant="link"
          className="justify-self-start text-destructive hover:text-destructive"
          onClick={() => onAskingChange(true)}
        >
          Cancelar {what}
        </Button>
      </section>
    );
  }
  return (
    <section className="grid gap-3 pb-10">
      <h2 ref={question} tabIndex={-1} className="type-title outline-none">
        Cancelar {isConfirmed ? "a reserva" : "o pedido"}?
      </h2>
      <p>O horário volta a ficar livre para outra pessoa.</p>
      {policy}
      {(paid || isConfirmed) && (
        <p>
          {paid ? "Você já pagou: combine" : "Se você já pagou, combine"} a devolução com a quadra. O
          dinheiro está com ela.
        </p>
      )}
      {failure && (
        <Alert variant="destructive" title="Não deu para cancelar">
          {failure}
        </Alert>
      )}
      <Button
        variant="destructive"
        size="lg"
        className="mt-1"
        loading={isLoading}
        onClick={cancel}
      >
        {isLoading ? "Cancelando…" : `Sim, cancelar ${what}`}
      </Button>
      <Button variant="outline" size="lg" disabled={isLoading} onClick={() => onAskingChange(false)}>
        Manter {what}
      </Button>
    </section>
  );
}

function UnknownBooking() {
  return (
    <Problem title="Reserva não encontrada">
      <p>
        Confira se o link está inteiro. Se você reservou neste aparelho, a reserva também aparece na
        página da quadra.
      </p>
    </Problem>
  );
}

/** Mesmos lugares da tela pronta. Também é o que aparece antes de o JavaScript chegar. */
function BookingSkeleton() {
  return (
    <main
      role="status"
      aria-label="Carregando a reserva"
      className="grid flex-1 content-start justify-items-start gap-3 pt-12"
    >
      <div className="h-10 w-3/5 rounded-sm bg-muted" />
      <div className="h-9 w-1/2 rounded-sm bg-muted" />
      <div className="h-6 w-full rounded-sm bg-muted" />
      <div className="h-6 w-4/5 rounded-sm bg-muted" />
      <div className="mt-5 h-30 w-full rounded-lg bg-muted" />
      <div className="h-14 w-full rounded-lg bg-muted" />
    </main>
  );
}
