"use client";

import type { BookingByLink } from "@racha/contracts";
import { formatCents, utcToLocal } from "@racha/core";
import { cn } from "cn";
import { Ban, Check, ChevronLeft, Clock, Lock, MessageCircle, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Invite } from "@/features/presenca/invite";
import { api, isApiError, messageOf } from "@/lib/api";
import { idInPath, useAddress } from "./address";
import { RETRY } from "./availability";
import { BookingFacts } from "./booking-facts";
import {
  clearHandoff,
  markNotified,
  readHandoff,
  refreshSavedBooking,
  savedBooking,
} from "./device";
import { deadlineLabel } from "./labels";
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
  const { arena, status, courtName, startsAt, endsAt, priceCents, paid, pix, rachaToken } = booking;
  const isWaiting = status === "solicitada";
  const isActive = isWaiting || status === "confirmada";
  const isOver = !isActive && status !== "concluida";
  return (
    <>
      <a
        href={`/q/${arena.slug}`}
        className="-mx-2 flex min-h-14 items-center gap-1 rounded-lg px-2 text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronLeft aria-hidden="true" className="size-5 shrink-0" />
        <span className="min-w-0 truncate">{arena.name}</span>
      </a>
      <main className="grid flex-1 content-start gap-6 pb-10">
        <Situation booking={booking} />
        {isStale && (
          <Alert>Não deu para atualizar agora. Esta é a última situação que chegou aqui.</Alert>
        )}
        {isWaiting && <NotifyArena booking={booking} />}
        {isOver && <NextStep booking={booking} />}

        <section aria-label="Quando e onde" className="border-t pt-5">
          <BookingFacts startsAt={startsAt} endsAt={endsAt} courtName={courtName}>
            <p className="break-words text-muted-foreground">
              {arena.name}
              {arena.address && `, ${arena.address}`}
            </p>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-lg font-semibold tabular-nums">
              {formatCents(priceCents)}
              {paid && (
                <Badge variant="success">
                  <Check /> Pago
                </Badge>
              )}
            </p>
          </BookingFacts>
          {isActive && priceCents !== expectedPriceCents && (
            <Alert className="mt-3">
              A quadra mudou o valor enquanto você reservava. Antes era{" "}
              {formatCents(expectedPriceCents)}.
            </Alert>
          )}
        </section>

        {isActive && !paid && <Payment pix={pix} priceCents={priceCents} isWaiting={isWaiting} />}
        {status === "confirmada" && (rachaToken ? endsAt : startsAt) > Date.now() && (
          <Invite
            booking={booking}
            isMain={paid || !pix}
            onCreated={(rachaToken) => onChange({ ...booking, rachaToken })}
            onFailed={onReload}
          />
        )}
        {status === "confirmada" && (
          <a
            href={questionMessage(booking)}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
          >
            <MessageCircle /> Falar com a quadra
          </a>
        )}
        {status === "concluida" && (
          <a href={`/q/${arena.slug}`} className={buttonVariants({ size: "lg" })}>
            Reservar de novo
          </a>
        )}
        {isActive && <KeepLink />}
        {isActive && startsAt > Date.now() && (
          <Cancel booking={booking} onCancelled={onChange} onFailed={onReload} />
        )}
      </main>
    </>
  );
}

const SITUATIONS: Record<
  BookingByLink["status"],
  { title: string; icon: LucideIcon; className: string }
> = {
  solicitada: {
    title: "Esperando a quadra confirmar",
    icon: Clock,
    className: "bg-pending-bg text-pending",
  },
  confirmada: { title: "Reserva confirmada", icon: Check, className: "bg-success-bg text-success" },
  concluida: { title: "Reserva concluída", icon: Check, className: "bg-muted text-foreground" },
  recusada: {
    title: "A quadra recusou o pedido",
    icon: X,
    className: "bg-destructive-bg text-destructive",
  },
  expirada: {
    title: "O pedido venceu",
    icon: Clock,
    className: "bg-destructive-bg text-destructive",
  },
  cancelada: { title: "Reserva cancelada", icon: Ban, className: "bg-muted text-foreground" },
};

/** Primeira coisa da tela: em que pé está, em uma frase. */
function Situation({ booking }: { booking: BookingByLink }) {
  const { title, icon: Icon, className } = SITUATIONS[booking.status];
  return (
    <section role="status" className={`flex gap-3 rounded-lg px-4 py-4 ${className}`}>
      <Icon aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
      <div className="min-w-0 leading-snug">
        <h1 className="text-xl leading-tight font-semibold">{title}</h1>
        <p className="mt-1">{explain(booking)}</p>
      </div>
    </section>
  );
}

function explain({ status, expiresAt }: BookingByLink): string {
  switch (status) {
    case "solicitada":
      return expiresAt === null
        ? "O horário está guardado para você."
        : `O horário fica guardado até ${deadlineLabel(expiresAt)}. Sem resposta, o pedido vence.`;
    case "confirmada":
      return "O horário é seu.";
    case "concluida":
      return "Esse jogo já aconteceu.";
    case "recusada":
      return "Você não tem reserva neste horário.";
    case "expirada":
      return `A quadra não respondeu${expiresAt === null ? "" : ` até ${deadlineLabel(expiresAt)}`}. Você não tem reserva neste horário.`;
    case "cancelada":
      return "O horário voltou a ficar livre.";
  }
}

/** O dono só fica sabendo por esta mensagem: é o passo que falta logo depois de pedir. */
function NotifyArena({ booking }: { booking: BookingByLink }) {
  const [isNotified, setNotified] = useState(() => savedBooking(booking.token)?.notified ?? false);
  return (
    <section className="grid gap-3">
      <p className="leading-snug">
        {isNotified ? (
          "Mandou a mensagem? Agora é só esperar. Esta tela atualiza sozinha."
        ) : (
          <>
            <strong className="font-semibold">Falta avisar a quadra.</strong> É pela sua mensagem que
            ela fica sabendo do pedido.
          </>
        )}
      </p>
      <a
        href={requestMessage(booking)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => {
          markNotified(booking.token);
          setNotified(true);
        }}
        className={cn(
          buttonVariants({ variant: isNotified ? "outline" : "whatsapp", size: "lg" }),
        )}
      >
        <MessageCircle /> {isNotified ? "Avisar de novo" : "Avisar no WhatsApp"}
      </a>
    </section>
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
    <section className={paid ? "grid gap-3" : "grid gap-3 border-t pt-5"}>
      <div className="leading-snug">
        <h2 className="font-semibold">{paid ? "Você já pagou" : "Já fez o Pix?"}</h2>
        <p className={paid ? "mt-1" : "mt-1 text-muted-foreground"}>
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
        className={cn(buttonVariants({ variant: paid ? "whatsapp" : "outline", size: "lg" }))}
      >
        <MessageCircle /> Falar com a quadra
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

function Payment({
  pix,
  priceCents,
  isWaiting,
}: Pick<BookingByLink, "pix" | "priceCents"> & { isWaiting: boolean }) {
  const [isOpen, setOpen] = useState(!isWaiting);
  return (
    <section className="grid gap-3 border-t pt-5">
      <div className="leading-snug">
        <h2 className="font-semibold">
          {isWaiting ? "Pague depois da confirmação" : "Pague para a quadra"}
        </h2>
        <p className="mt-1 text-muted-foreground">
          {!pix
            ? "Combine o pagamento direto com a quadra."
            : isWaiting
              ? "Assim, se ela recusar, você não precisa pedir o dinheiro de volta. Pague antes só se ela pedir."
              : "Por Pix, com o valor já preenchido."}
        </p>
      </div>
      {pix &&
        (isOpen || !isWaiting ? (
          <PixPayment pix={pix} priceCents={priceCents} isMain={!isWaiting} />
        ) : (
          <Button variant="outline" size="lg" onClick={() => setOpen(true)}>
            Ver o Pix da quadra
          </Button>
        ))}
    </section>
  );
}

/** O link é a única chave da reserva: quem perde não acompanha, e quem recebe pode cancelar. */
function KeepLink() {
  const url = window.location.origin + window.location.pathname;
  const canShare = typeof navigator.share === "function";
  return (
    <section className="grid gap-3 border-t pt-5">
      <div className="leading-snug">
        <h2 className="flex items-center gap-2 font-semibold">
          <Lock aria-hidden="true" className="size-4 shrink-0" /> O link desta página é só seu
        </h2>
        <p className="mt-1 text-muted-foreground">
          Guarde para acompanhar a reserva. Não mande no grupo: quem abre também pode cancelar.
        </p>
      </div>
      <div className={canShare ? "grid grid-cols-2 gap-2" : "grid"}>
        <CopyButton variant="outline" className="px-2" text={url}>
          Copiar para mim
        </CopyButton>
        {canShare && (
          <Button
            variant="outline"
            className="px-2"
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
  onCancelled,
  onFailed,
}: {
  booking: BookingByLink;
  onCancelled: (booking: BookingByLink) => void;
  /** A situação pode ter mudado: a tela confere. */
  onFailed: () => void;
}) {
  const [isAsking, setAsking] = useState(false);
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
      <section className="grid gap-3 border-t pt-5">
        {policy}
        <Button variant="ghost" size="lg" onClick={() => setAsking(true)}>
          Cancelar {what}
        </Button>
      </section>
    );
  }
  return (
    <section className="grid gap-3 border-t pt-5 pb-2 leading-snug">
      <h2 ref={question} tabIndex={-1} className="text-lg font-semibold outline-none">
        {isConfirmed ? "Cancelar a reserva?" : "Cancelar o pedido?"}
      </h2>
      <p>O horário volta a ficar livre para outra pessoa.</p>
      {policy}
      {(paid || isConfirmed) && (
        <p>
          {paid ? "Você já pagou: combine" : "Se você já pagou, combine"} a devolução com a quadra. O
          dinheiro está com ela.
        </p>
      )}
      {failure && <Alert variant="destructive">{failure}</Alert>}
      <Button variant="destructive" size="lg" loading={isLoading} onClick={cancel}>
        {isLoading ? "Cancelando…" : `Sim, cancelar ${what}`}
      </Button>
      <Button variant="ghost" size="lg" disabled={isLoading} onClick={() => setAsking(false)}>
        Manter {what}
      </Button>
    </section>
  );
}

function UnknownBooking() {
  return (
    <Problem title="Reserva não encontrada">
      <p className="text-lg text-balance text-muted-foreground">
        Confira se o link está inteiro. Se você reservou neste aparelho, a reserva também aparece na
        página da quadra.
      </p>
    </Problem>
  );
}

/** Também é o que aparece antes de o JavaScript chegar. */
function BookingSkeleton() {
  const block = "animate-pulse rounded-lg bg-muted";
  return (
    <main role="status" aria-label="Carregando a reserva" className="grid flex-1 content-start gap-6 pt-14">
      <div className={`h-24 ${block}`} />
      <div className={`h-12 ${block}`} />
      <div className={`h-28 ${block}`} />
      <div className={`h-12 ${block}`} />
    </main>
  );
}
