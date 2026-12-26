import type { Booking } from "@racha/contracts";
import {
  agendaRows,
  formatCents,
  formatTime,
  formatTimeRange,
  localDayInterval,
  splitPast,
  utcToLocal,
} from "@racha/core";
import type { AgendaRow, Interval } from "@racha/core";
import { CheckIcon, ChevronDown, ClockIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { SlotRow } from "@/components/ui/slot-row";
import { isUnpaid, tablePriceCents, timeLeft } from "./model";
import type { CourtAgenda } from "./model";

export interface FreeSlot extends Interval {
  courtId: string;
}

/**
 * O dia de uma quadra em linhas, com a mesma peça que o cliente vê: aqui, cada reserva tem
 * nome e pagamento. Com o dia inteiro no passado, nada fica recolhido.
 */
export function DayList({
  day,
  date,
  now,
  from = now,
  highlightId,
  onOpen,
  onPick,
}: {
  day: CourtAgenda;
  date: string;
  now: number;
  /** O que acabou antes daqui fica recolhido. */
  from?: number;
  /** Reserva que acabou de entrar. */
  highlightId?: string;
  onOpen: (booking: Booking) => void;
  onPick: (slot: FreeSlot) => void;
}) {
  const [showPast, setShowPast] = useState(false);
  const { past, rows } = splitPast(agendaRows(day), from);
  const isFolded = past.length > 0 && rows.length > 0;
  const isHighlightPast = past.some(({ id }) => id === highlightId);
  // Lançada depois de acontecer: está no trecho recolhido.
  useEffect(() => {
    if (isHighlightPast) setShowPast(true);
  }, [isHighlightPast]);

  const booked = (booking: Booking) => (
    <li key={booking.id}>
      <BookingRow
        booking={booking}
        date={date}
        now={now}
        isNew={booking.id === highlightId}
        onOpen={() => onOpen(booking)}
      />
    </li>
  );
  return (
    <div className="grid grid-cols-1 gap-3">
      {day.open.length === 0 && <SlotRow variant="busy" label="Fechada neste dia" />}
      {isFolded && (
        <Button
          variant="link"
          className="justify-self-start text-muted-foreground"
          aria-expanded={showPast}
          onClick={() => setShowPast(!showPast)}
        >
          {showPast ? "Esconder o que passou" : `Mais cedo: ${pastText(past)}`}
          <ChevronDown aria-hidden="true" className={showPast ? "rotate-180" : undefined} />
        </Button>
      )}
      {past.length > 0 && (showPast || !isFolded) && (
        <ul className="grid grid-cols-1 gap-1">{past.map(booked)}</ul>
      )}
      {rows.length > 0 && (
        <ul className="grid grid-cols-1 gap-1">
          {rows.map((row) =>
            row.kind === "reserva" ? (
              booked(row.booking)
            ) : (
              <li key={row.startsAt}>
                <EmptyRow row={row} court={day.court} onPick={onPick} />
              </li>
            ),
          )}
        </ul>
      )}
      {past.length === 0 && rows.length === 0 && day.open.length > 0 && (
        <p className="text-muted-foreground">Nenhuma reserva neste dia.</p>
      )}
    </div>
  );
}

function pastText(past: readonly Booking[]): string {
  const unpaid = past.filter(isUnpaid).length;
  const count = past.length === 1 ? "1 reserva" : `${past.length} reservas`;
  return unpaid > 0 ? `${count}, ${unpaid} a pagar` : count;
}

/** Livre, que abre a reserva já com a hora, ou a pausa entre duas partes do dia. */
function EmptyRow({
  row,
  court,
  onPick,
}: {
  row: Exclude<AgendaRow<Booking>, { kind: "reserva" }>;
  court: CourtAgenda["court"];
  onPick: (slot: FreeSlot) => void;
}) {
  if (row.kind === "fechado") {
    return <SlotRow variant="busy" time={formatTimeRange(row)} label="Fechada" />;
  }
  const { startsAt, endsAt } = row;
  const minutes = Math.min(60, (endsAt - startsAt) / 60_000);
  const priceCents = tablePriceCents(court, startsAt, minutes);
  return (
    <SlotRow
      variant="free"
      time={clock(startsAt)}
      label={minutes < 60 ? `Livre · ${minutes} min` : "Livre"}
      aside={
        priceCents !== null && (
          <span className="text-muted-foreground">{formatCents(priceCents, { short: true })}</span>
        )
      }
      aria-label={`Reservar ${court.name}, ${formatTimeRange(row)}`}
      onClick={() => onPick({ startsAt, endsAt, courtId: court.id })}
    />
  );
}

function BookingRow({
  booking,
  date,
  now,
  isNew,
  onOpen,
}: {
  booking: Booking;
  date: string;
  now: number;
  isNew: boolean;
  onOpen: () => void;
}) {
  const { customerName, status, origin, expiresAt, startsAt, endsAt } = booking;
  const isRequest = status === "solicitada";
  const word = isRequest ? "Pedido" : isUnpaid(booking) ? "A pagar" : "Pago";
  const deadline = isRequest && expiresAt !== null && `vence em ${timeLeft(expiresAt, now)}`;
  const isFromEve = startsAt < localDayInterval(date).startsAt;
  return (
    <SlotRow
      variant={isRequest ? "pending" : "booked"}
      data-booking={booking.id}
      className={isNew ? "ring-2 ring-selected" : undefined}
      time={isFromEve ? `até ${clock(endsAt)}` : clock(startsAt)}
      label={
        <>
          <span className="flex">
            <span className="truncate">{customerName}</span>
            {origin === "fixo" && <span className="shrink-0">{"\u00a0"}· fixo</span>}
          </span>
          {deadline && <span className="block font-normal">{deadline}</span>}
        </>
      }
      aside={
        <span className="flex items-center gap-1.5">
          {isRequest && <ClockIcon aria-hidden="true" className="size-5" />}
          {word === "Pago" && <CheckIcon aria-hidden="true" className="size-5 text-success" />}
          <span className={ASIDE_COLOR[word]}>{word}</span>
        </span>
      }
      aria-label={[customerName, formatTimeRange(booking), word, deadline].filter(Boolean).join(", ")}
      onClick={onOpen}
    />
  );
}

const ASIDE_COLOR = { Pedido: "", "A pagar": "text-muted-foreground", Pago: "text-success" };

const clock = (instant: number) => formatTime(utcToLocal(instant).time);
