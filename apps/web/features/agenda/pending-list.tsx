import type { Arena, Booking } from "@racha/contracts";
import { firstName, formatCents } from "@racha/core";
import { ClockIcon, XIcon } from "lucide-react";
import { Fragment, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Gone } from "./agenda";
import { capitalized, courtName, timeLeft, whenOf } from "./model";

/** Quantos aparecem antes de "Ver todos": o dia precisa continuar à vista embaixo. */
const VISIBLE = 2;

/**
 * O que falta responder em todas as quadras, do prazo mais curto ao mais longo. O pedido que
 * vence com a tela aberta não some: fica aqui até a pessoa ver.
 */
export function PendingList({
  arena,
  pending,
  gone,
  empty,
  today,
  now,
  onOpen,
  onDismiss,
}: {
  arena: Arena;
  pending: readonly Booking[];
  gone: readonly Gone[];
  /** O que aparece quando não há nada para responder. */
  empty?: React.ReactNode;
  today: string;
  now: number;
  onOpen: (booking: Booking) => void;
  onDismiss: (bookingId: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const isLong = pending.length > VISIBLE + 1;
  const shown = isLong && !showAll ? pending.slice(0, VISIBLE) : pending;

  return (
    <section aria-label="Pedidos" className="grid grid-cols-1 gap-2">
      <h2 aria-live="polite" className={pending.length > 0 ? "type-title" : "sr-only"}>
        {pending.length === 1 ? "1 pedido para responder" : `${pending.length} pedidos para responder`}
      </h2>
      {pending.length === 0 && gone.length === 0 && empty}

      {gone.map(({ booking, reason }) => {
        const { day, hours } = whenOf(arena, booking, today);
        const name = firstName(booking.customerName);
        return (
          <div key={booking.id} className="flex items-start rounded-lg bg-muted p-1">
            <button
              type="button"
              onClick={() => onOpen(booking)}
              className="min-w-0 flex-1 cursor-pointer rounded-lg p-3 text-left wrap-anywhere outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="font-semibold">
                {reason === "expirada" ? `O pedido de ${name} venceu.` : `${name} cancelou o pedido.`}
              </span>{" "}
              {capitalized(day)}, {hours}
              {arena.courts.length > 1 && `, ${courtName(arena, booking.courtId)}`}. O horário está livre
              de novo.{" "}
              <span className="font-semibold text-link">Ver</span>
            </button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Fechar aviso"
              onClick={() => onDismiss(booking.id)}
            >
              <XIcon />
            </Button>
          </div>
        );
      })}

      {shown.length > 0 && (
        <ul className="grid grid-cols-1 gap-2">
          {shown.map((booking) => (
            <li key={booking.id}>
              <Request arena={arena} booking={booking} today={today} now={now} onOpen={() => onOpen(booking)} />
            </li>
          ))}
        </ul>
      )}

      {isLong && (
        <Button variant="outline" onClick={() => setShowAll(!showAll)} aria-expanded={showAll}>
          {showAll ? "Mostrar menos" : `Ver os outros ${pending.length - VISIBLE}`}
        </Button>
      )}
    </section>
  );
}

function Request({
  arena,
  booking,
  today,
  now,
  onOpen,
}: {
  arena: Arena;
  booking: Booking;
  today: string;
  now: number;
  onOpen: () => void;
}) {
  const { day, hours, note } = whenOf(arena, booking, today);
  const details = [
    `${capitalized(day)}, ${hours}${note ? ` (${note})` : ""}`,
    arena.courts.length > 1 && courtName(arena, booking.courtId),
    formatCents(booking.priceCents, { short: true }),
  ].filter((detail) => detail !== false);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full cursor-pointer items-center gap-3 rounded-lg border border-dashed border-pending bg-pending-bg px-4 py-3 text-left transition-[filter] outline-none hover:brightness-97 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:brightness-94"
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{booking.customerName}</span>
        <span className="block wrap-anywhere">
          {details.map((detail, i) => (
            // Cada dado quebra inteiro: "Society" e "2" ficam na mesma linha.
            <Fragment key={detail}>
              <span className="inline-block">
                {detail}
                {i < details.length - 1 && "\u00a0·"}
              </span>{" "}
            </Fragment>
          ))}
        </span>
      </span>
      {booking.expiresAt !== null && (
        <span className="flex shrink-0 items-center gap-1.5 font-semibold text-pending">
          <ClockIcon aria-hidden="true" className="size-5" />
          <span className="sr-only">Vence em </span>
          {timeLeft(booking.expiresAt, now)}
        </span>
      )}
    </button>
  );
}
