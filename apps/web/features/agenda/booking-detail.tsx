import type { Arena, Booking } from "@racha/contracts";
import { bookingMessage, firstName, formatCents, whatsAppChatUrl } from "@racha/core";
import { Check, Clock, MessageCircle, Phone, Repeat, TriangleAlert, X } from "lucide-react";
import { cn } from "cn";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Option, OptionGroup } from "@/components/ui/option";
import { formatPhone } from "@/features/quadra/format";
import { api, isApiError, messageOf } from "@/lib/api";
import { changeBooking, refreshAgenda } from "./data";
import { capitalized, courtName, timeLeft, whenOf } from "./model";
import { forgetRelease, release, sendRelease } from "./releases";
import type { Release } from "./releases";
import { SheetBody, SheetFooter, SheetHeader } from "./sheet";

type Action = "confirm" | "confirmPaid" | "paid" | "complete";

/**
 * A reserva aberta. As ações mudam com a situação, e cada uma é um toque. `booking` já passou
 * por `statusNow`: recusada há pouco aparece recusada, com "Desfazer".
 */
export function BookingDetail({
  arena,
  booking,
  releaseItem,
  today,
  now,
  onRebook,
  onDeleteRecurring,
}: {
  arena: Arena;
  booking: Booking;
  /** A recusa ou o cancelamento que ainda não chegou ao servidor. */
  releaseItem: Release | undefined;
  today: string;
  now: number;
  /** Lança à mão a reserva de um pedido que venceu. */
  onRebook: (booking: Booking) => void;
  onDeleteRecurring: (booking: Booking) => void;
}) {
  const [busy, setBusy] = useState<Action | null>(null);
  const [failure, setFailure] = useState<unknown>();
  /** Mudou agora, nesta folha: falta avisar o cliente. */
  const [justChanged, setJustChanged] = useState(false);

  const { status, customerName, customerPhone, priceCents, note, paidAt } = booking;
  const { day, hours, note: lateNote } = whenOf(arena, booking, today);
  const name = firstName(customerName);
  const isPending = status === "solicitada";
  const isConfirmed = status === "confirmada";
  const isReleased = status === "recusada" || status === "cancelada";
  const isRecurring = booking.recurringBookingId !== null;
  const isAnswered = justChanged && releaseItem?.state !== "failed";

  async function run(action: Action, patch: Parameters<typeof changeBooking>[1]) {
    setBusy(action);
    setFailure(undefined);
    try {
      await changeBooking(booking.id, patch);
      if (patch.status === "confirmada") setJustChanged(true);
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(null);
    }
  }

  function letGo(to: Release["to"]) {
    setFailure(undefined);
    setJustChanged(true);
    release(booking, to);
  }

  const notice = (status === "confirmada" || isReleased) && {
    href: whatsAppChatUrl(
      customerPhone,
      bookingMessage({
        status,
        customerName,
        arenaName: arena.name,
        courtName: courtName(arena, booking.courtId),
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
        url: `${window.location.origin}/reserva/${booking.token}`,
      }),
    ),
    // Quem vai avisar já decidiu: o cliente não pode abrir o link e ver a situação antiga.
    onClick: () => void sendRelease(booking.id),
  };

  return (
    <>
      <SheetHeader>{customerName}</SheetHeader>
      <SheetBody>
        <div role="status" className="flex flex-wrap items-center gap-2">
          <StatusBadge booking={booking} />
          {isPending && booking.expiresAt !== null && (
            <span className="text-pending tabular-nums">Vence em {timeLeft(booking.expiresAt, now)}</span>
          )}
          {isRecurring && (
            <Badge variant="outline">
              <Repeat /> Horário fixo
            </Badge>
          )}
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-3">
          <p className="min-w-0 text-lg leading-snug font-medium tabular-nums">
            {capitalized(day)}, {hours}
          </p>
          <p className="shrink-0 text-xl font-semibold tabular-nums">{formatCents(priceCents)}</p>
        </div>
        <p className="wrap-anywhere text-muted-foreground">
          {[courtName(arena, booking.courtId), lateNote].filter(Boolean).join(" · ")}
        </p>
        {note && (
          <p className="mt-3 rounded-lg bg-muted px-3 py-2.5 wrap-anywhere">
            <span className="sr-only">Observação: </span>
            {note}
          </p>
        )}

        {customerPhone && (
          <div className="mt-3 flex items-center gap-2">
            <p className="min-w-0 flex-1 tabular-nums select-all">{formatPhone(customerPhone)}</p>
            <a
              href={`tel:${customerPhone}`}
              aria-label={`Ligar para ${name}`}
              className={cn(buttonVariants({ variant: "outline", className: "px-3" }))}
            >
              <Phone /> Ligar
            </a>
            <a
              href={whatsAppChatUrl(customerPhone)}
              target="_blank"
              rel="noopener"
              aria-label={`Conversar com ${name} no WhatsApp`}
              className={buttonVariants({ variant: "whatsapp", size: "icon" })}
            >
              <MessageCircle className="size-5" />
            </a>
          </div>
        )}

        {(isConfirmed || status === "concluida") && (
          <OptionGroup legend="Pagamento" className="mt-5" aria-busy={busy === "paid"}>
            {[false, true].map((paid) => (
              <Option
                key={String(paid)}
                name="pagamento"
                checked={(paidAt !== null) === paid}
                disabled={busy !== null}
                onChange={() => void run("paid", { paid })}
                className="flex-1"
              >
                {paid ? "Pago" : "Falta pagar"}
              </Option>
            ))}
          </OptionGroup>
        )}

        {status === "expirada" && (
          <p className="mt-4">
            O prazo para responder acabou e o horário voltou a ficar livre. Se o Pix caiu na sua conta,
            reserve para {name}.
          </p>
        )}
        {isReleased && (
          <p className="mt-4">
            O horário está livre de novo.
            {paidAt !== null && ` ${name} já tinha pago: combine a devolução.`}
          </p>
        )}

        {failure !== undefined &&
          (isApiError(failure, "invalid_transition", "request_expired") ? (
            // A situação nova já está na tela; falta dizer por que o toque não valeu.
            <Alert className="mt-4">A reserva mudou enquanto você olhava. Agora ela está assim.</Alert>
          ) : (
            <Alert variant="destructive" className="mt-4">
              {messageOf(failure)}
            </Alert>
          ))}
        {releaseItem?.state === "failed" && (
          <Alert variant="destructive" className="mt-4">
            Não deu para {releaseItem.to === "recusada" ? "recusar" : "cancelar"}.{" "}
            {releaseItem.error ? messageOf(releaseItem.error) : "Tente de novo."}
          </Alert>
        )}

        {isConfirmed && !isAnswered && (
          <div className="mt-5 grid gap-2">
            {notice && customerPhone && (
              <a
                {...notice}
                target="_blank"
                rel="noopener"
                className={cn(buttonVariants({ variant: "outline" }))}
              >
                <MessageCircle /> Mandar a confirmação
              </a>
            )}
            {booking.startsAt <= now && (
              <Button
                variant="outline"
                loading={busy === "complete"}
                disabled={busy !== null}
                onClick={() => void run("complete", { status: "concluida" })}
              >
                <Check /> {busy === "complete" ? "Concluindo…" : "Concluir: o jogo aconteceu"}
              </Button>
            )}
            <Button variant="destructive" disabled={busy !== null} onClick={() => letGo("cancelada")}>
              {isRecurring ? "Cancelar só este dia" : "Cancelar reserva"}
            </Button>
            {isRecurring && (
              <Button variant="ghost" disabled={busy !== null} onClick={() => onDeleteRecurring(booking)}>
                Excluir o horário fixo
              </Button>
            )}
          </div>
        )}
      </SheetBody>

      {isPending && (
        <SheetFooter>
          {priceCents > 0 && (
            <p className="flex gap-2 leading-snug">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-4.5 shrink-0" />
              <span>
                <strong className="font-semibold">Confira no extrato do banco</strong>, não no comprovante.
                Comprovante falso é golpe comum.
              </span>
            </p>
          )}
          {priceCents > 0 && (
            <Button
              size="lg"
              loading={busy === "confirmPaid"}
              disabled={busy !== null}
              onClick={() => void run("confirmPaid", { status: "confirmada", paid: true })}
            >
              {busy === "confirmPaid" ? "Confirmando…" : "O Pix caiu, confirmar"}
            </Button>
          )}
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <Button size="lg" variant="destructive" disabled={busy !== null} onClick={() => letGo("recusada")}>
              Recusar
            </Button>
            <Button
              size="lg"
              variant={priceCents > 0 ? "outline" : "default"}
              loading={busy === "confirm"}
              disabled={busy !== null}
              onClick={() => void run("confirm", { status: "confirmada" })}
            >
              {busy === "confirm" ? "Confirmando…" : priceCents > 0 ? "Confirmar sem Pix" : "Confirmar"}
            </Button>
          </div>
        </SheetFooter>
      )}

      {notice && isAnswered && (
        <SheetFooter>
          <a
            {...notice}
            target="_blank"
            rel="noopener"
            className={buttonVariants({ variant: "whatsapp", size: "lg" })}
          >
            <MessageCircle /> Avisar {name.length > 14 ? "o cliente" : name} no WhatsApp
          </a>
          {releaseItem?.state === "waiting" && (
            <Button
              size="lg"
              variant="outline"
              onClick={() => {
                forgetRelease(booking.id);
                setJustChanged(false);
              }}
            >
              Desfazer
            </Button>
          )}
        </SheetFooter>
      )}

      {status === "expirada" && (
        <SheetFooter>
          <Button size="lg" onClick={() => onRebook(booking)}>
            Reservar para {name.length > 14 ? "o cliente" : name}
          </Button>
        </SheetFooter>
      )}
    </>
  );
}

function StatusBadge({ booking: { status } }: { booking: Booking }) {
  switch (status) {
    case "solicitada":
      return (
        <Badge variant="pending">
          <Clock /> Esperando você
        </Badge>
      );
    case "confirmada":
      return (
        <Badge variant="success">
          <Check /> Confirmada
        </Badge>
      );
    case "concluida":
      return (
        <Badge variant="secondary">
          <Check /> Concluída
        </Badge>
      );
    case "recusada":
    case "cancelada":
      return (
        <Badge variant="destructive">
          <X /> {status === "recusada" ? "Recusada" : "Cancelada"}
        </Badge>
      );
    case "expirada":
      return (
        <Badge variant="secondary">
          <Clock /> Expirada
        </Badge>
      );
  }
}

/**
 * Excluir o horário fixo tira todas as datas que faltam, então pergunta antes. O total só
 * existe depois: nenhuma rota conta as datas sem excluir.
 */
export function DeleteRecurring({
  recurringId,
  customerName,
  title,
  onBack,
  onDeleted,
}: {
  recurringId: string;
  customerName: string;
  /** "Toda quarta, 19h às 20h". */
  title: string;
  onBack: () => void;
  onDeleted?: () => void;
}) {
  const [isDeleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [count, setCount] = useState<number>();

  async function remove() {
    setDeleting(true);
    setFailure(undefined);
    try {
      const { cancelledCount } = await api("DELETE /api/recurring-bookings/:id", {
        params: { id: recurringId },
      });
      setCount(cancelledCount);
      onDeleted?.();
      void refreshAgenda();
    } catch (error) {
      setFailure(error);
    } finally {
      setDeleting(false);
    }
  }

  if (count !== undefined) {
    return (
      <>
        <SheetHeader>Horário fixo excluído</SheetHeader>
        <SheetBody>
          <p role="status">
            {count === 1 ? "1 data saiu da agenda e ficou livre." : `${count} datas saíram da agenda e ficaram livres.`}{" "}
            As que já passaram continuam lá.
          </p>
        </SheetBody>
        <SheetFooter>
          <Button size="lg" variant="outline" onClick={onBack}>
            Fechar
          </Button>
        </SheetFooter>
      </>
    );
  }
  return (
    <>
      <SheetHeader>Excluir o horário fixo?</SheetHeader>
      <SheetBody>
        <p className="font-medium wrap-anywhere">
          {title}, {customerName}
        </p>
        <p className="mt-2 text-muted-foreground">
          Todas as próximas datas saem da agenda e ficam livres na sua página. As que já passaram
          continuam. Não dá para desfazer.
        </p>
        {failure !== undefined && (
          <Alert variant="destructive" className="mt-4">
            {messageOf(failure)}
          </Alert>
        )}
      </SheetBody>
      <SheetFooter>
        <Button size="lg" variant="destructive" loading={isDeleting} onClick={() => void remove()}>
          {isDeleting ? "Excluindo…" : "Excluir horário fixo"}
        </Button>
        <Button size="lg" variant="ghost" disabled={isDeleting} onClick={onBack}>
          Voltar
        </Button>
      </SheetFooter>
    </>
  );
}
