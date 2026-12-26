import type { Arena, Booking } from "@racha/contracts";
import { bookingMessage, firstName, whatsAppChatUrl } from "@racha/core";
import { cn } from "cn";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Option, OptionGroup } from "@/components/ui/option";
import { formatPhone } from "@/features/quadra/format";
import { api, isApiError, messageOf } from "@/lib/api";
import { BookingFacts, PixWarning, StatusBadge } from "./booking-parts";
import { changeBooking, refreshAgenda } from "./data";
import { courtName, whenOf } from "./model";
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
  const name = firstName(customerName);
  /** Nome comprido não cabe no botão. */
  const nameInButton = name.length > 14 ? "o cliente" : name;
  const isPending = status === "solicitada";
  const isConfirmed = status === "confirmada";
  const isReleased = status === "recusada" || status === "cancelada";
  const isRecurring = booking.recurringBookingId !== null;
  const isAnswered = justChanged && releaseItem?.state !== "failed";
  /** Reserva de pé, sem nada para avisar: dá para falar com o cliente, concluir ou cancelar. */
  const isSettled = isConfirmed && !isAnswered;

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
      <SheetHeader
        status={
          <div role="status">
            <StatusBadge booking={booking} now={now} />
          </div>
        }
      >
        {whenOf(arena, booking, today).hours}
      </SheetHeader>
      <SheetBody>
        <BookingFacts arena={arena} booking={booking} today={today} />

        <p className="type-title mt-6 wrap-anywhere">{customerName}</p>
        {customerPhone && (
          <>
            <p className="select-all">{formatPhone(customerPhone)}</p>
            <div className="mt-3 mb-2 flex flex-wrap gap-x-6 gap-y-4">
              <a
                href={`tel:${customerPhone}`}
                aria-label={`Ligar para ${name}`}
                className={cn(buttonVariants({ variant: "link" }), "min-w-11 justify-start")}
              >
                Ligar
              </a>
              {notice && isSettled ? (
                <a
                  {...notice}
                  target="_blank"
                  rel="noopener"
                  className={cn(buttonVariants({ variant: "link" }))}
                >
                  Mandar a confirmação
                </a>
              ) : (
                <WhatsAppLink phone={customerPhone} name={name} variant="link" />
              )}
            </div>
          </>
        )}
        {note && (
          <p className="mt-4 rounded-lg bg-muted p-4 wrap-anywhere">
            <span className="sr-only">Observação: </span>
            {note}
          </p>
        )}

        {(isConfirmed || status === "concluida") && (
          <OptionGroup legend="Pagamento" className="mt-6" aria-busy={busy === "paid"}>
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
        {isSettled && booking.startsAt <= now && (
          <Button
            variant="outline"
            className="mt-4 w-full"
            loading={busy === "complete"}
            disabled={busy !== null}
            onClick={() => void run("complete", { status: "concluida" })}
          >
            {busy === "complete" ? "Concluindo…" : "Concluir: o jogo aconteceu"}
          </Button>
        )}

        {status === "expirada" && (
          <p className="mt-6">
            O prazo para responder acabou e o horário voltou a ficar livre. Se o Pix caiu na sua conta,
            reserve para {name}.
          </p>
        )}
        {isReleased && (
          <p className="mt-6">
            O horário está livre de novo.
            {paidAt !== null && ` ${name} já tinha pago: combine a devolução.`}
          </p>
        )}

        {failure !== undefined &&
          (isApiError(failure, "invalid_transition", "request_expired") ? (
            // A situação nova já está na tela; falta dizer por que o toque não valeu.
            <Alert className="mt-4" title="A reserva mudou enquanto você olhava">
              Agora ela está assim.
            </Alert>
          ) : (
            <Alert variant="destructive" className="mt-4" title="Não deu para salvar">
              {messageOf(failure)}
            </Alert>
          ))}
        {releaseItem?.state === "failed" && (
          <Alert
            variant="destructive"
            className="mt-4"
            title={`Não deu para ${releaseItem.to === "recusada" ? "recusar" : "cancelar"}`}
          >
            {releaseItem.error ? messageOf(releaseItem.error) : "Tente de novo."}
          </Alert>
        )}
      </SheetBody>

      {isPending && (
        <SheetFooter>
          {priceCents > 0 && (
            <>
              <PixWarning />
              <Button
                size="lg"
                className="mt-2"
                loading={busy === "confirmPaid"}
                disabled={busy !== null}
                onClick={() => void run("confirmPaid", { status: "confirmada", paid: true })}
              >
                {busy === "confirmPaid" ? "Confirmando…" : "O Pix caiu, confirmar"}
              </Button>
            </>
          )}
          <Button
            size="lg"
            variant={priceCents > 0 ? "outline" : "default"}
            loading={busy === "confirm"}
            disabled={busy !== null}
            onClick={() => void run("confirm", { status: "confirmada" })}
          >
            {busy === "confirm" ? "Confirmando…" : priceCents > 0 ? "Confirmar sem Pix" : "Confirmar"}
          </Button>
          <QuietDestructive disabled={busy !== null} onClick={() => letGo("recusada")}>
            Recusar pedido
          </QuietDestructive>
        </SheetFooter>
      )}

      {isSettled && (
        <SheetFooter>
          {customerPhone && <WhatsAppLink phone={customerPhone} name={name} size="lg" />}
          <Button
            size="lg"
            variant="destructive"
            disabled={busy !== null}
            onClick={() => letGo("cancelada")}
          >
            {isRecurring ? "Cancelar só este dia" : "Cancelar reserva"}
          </Button>
          {isRecurring && (
            <QuietDestructive disabled={busy !== null} onClick={() => onDeleteRecurring(booking)}>
              Excluir o horário fixo
            </QuietDestructive>
          )}
        </SheetFooter>
      )}

      {notice && isAnswered && (
        <SheetFooter>
          <a
            {...notice}
            target="_blank"
            rel="noopener"
            className={buttonVariants({ variant: "default", size: "lg" })}
          >
            Avisar {nameInButton} no WhatsApp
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
            Reservar para {nameInButton}
          </Button>
        </SheetFooter>
      )}
    </>
  );
}

/** Abre a conversa, sem texto pronto. */
const WhatsAppLink = ({
  phone,
  name,
  ...style
}: { phone: string; name: string } & Parameters<typeof buttonVariants>[0]) => (
  <a
    href={whatsAppChatUrl(phone)}
    target="_blank"
    rel="noopener"
    aria-label={`Chamar ${name} no WhatsApp`}
    className={cn(buttonVariants(style))}
  >
    Chamar no WhatsApp
  </a>
);

/** Tirar, quando já há outros botões na folha: só o texto. */
const QuietDestructive = (props: React.ComponentProps<typeof Button>) => (
  <Button
    variant="link"
    className="my-0 text-destructive hover:text-destructive"
    {...props}
  />
);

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
        <p className="font-semibold wrap-anywhere">
          {title}, {customerName}
        </p>
        <p className="mt-2">
          Todas as próximas datas saem da agenda e ficam livres na sua página. As que já passaram
          continuam. Não dá para desfazer.
        </p>
        {failure !== undefined && (
          <Alert variant="destructive" className="mt-4" title="Não deu para excluir">
            {messageOf(failure)}
          </Alert>
        )}
      </SheetBody>
      <SheetFooter>
        <Button size="lg" variant="destructive" loading={isDeleting} onClick={() => void remove()}>
          {isDeleting ? "Excluindo…" : "Excluir horário fixo"}
        </Button>
        <Button size="lg" variant="outline" disabled={isDeleting} onClick={onBack}>
          Voltar
        </Button>
      </SheetFooter>
    </>
  );
}
