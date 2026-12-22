import type { Arena, Booking } from "@racha/contracts";
import { firstName, formatCents } from "@racha/core";
import { CircleCheck, Clock, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Gone } from "./agenda";
import { capitalized, courtName, timeLeft, whenOf } from "./model";

/** Quantos aparecem antes de "Ver todos": o dia precisa continuar à vista embaixo. */
const VISIBLE = 2;

/**
 * O que falta responder, do prazo mais curto ao mais longo. O pedido que vence com a tela
 * aberta não some: fica aqui até a pessoa ver.
 */
export function PendingList({
  arena,
  pending,
  gone,
  today,
  now,
  onOpen,
  onDismiss,
}: {
  arena: Arena;
  pending: readonly Booking[];
  gone: readonly Gone[];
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
      <h2 aria-live="polite" className={pending.length > 0 ? "text-lg font-semibold" : "sr-only"}>
        {pending.length === 1 ? "1 pedido para responder" : `${pending.length} pedidos para responder`}
      </h2>
      {pending.length === 0 && gone.length === 0 && (
        <p className="flex items-center gap-2 text-muted-foreground">
          <CircleCheck aria-hidden="true" className="size-4.5 shrink-0" />
          Nenhum pedido para responder
        </p>
      )}

      {gone.map(({ booking, reason }) => {
        const { day, hours } = whenOf(arena, booking, today);
        const name = firstName(booking.customerName);
        return (
          <div key={booking.id} className="flex items-center rounded-lg bg-muted">
            <button
              type="button"
              onClick={() => onOpen(booking)}
              className="min-w-0 flex-1 rounded-lg py-2.5 pl-3 text-left leading-snug wrap-anywhere outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="font-semibold">
                {reason === "expirada" ? `O pedido de ${name} venceu.` : `${name} cancelou o pedido.`}
              </span>{" "}
              <span className="text-muted-foreground">
                {capitalized(day)}, {hours}, está livre de novo.
              </span>{" "}
              <span className="font-medium text-link underline underline-offset-4">Ver</span>
            </button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Fechar aviso"
              onClick={() => onDismiss(booking.id)}
            >
              <X />
            </Button>
          </div>
        );
      })}

      {shown.length > 0 && (
        <ul className="grid grid-cols-1 gap-2">
          {shown.map((booking) => {
            const { day, hours, note } = whenOf(arena, booking, today);
            return (
              <li key={booking.id}>
                <button
                  type="button"
                  onClick={() => onOpen(booking)}
                  className="flex w-full items-start gap-3 rounded-lg bg-pending-bg px-3 py-2.5 text-left leading-snug transition outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{booking.customerName}</span>
                    <span className="block text-pretty wrap-anywhere tabular-nums">
                      {capitalized(day)}, {hours}
                      {note && ` (${note})`}
                      {arena.courts.length > 1 && `, ${courtName(arena, booking.courtId)}`}
                    </span>
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    <span className="block font-semibold">
                      {formatCents(booking.priceCents, { short: true })}
                    </span>
                    {booking.expiresAt !== null && (
                      <span className="flex items-center justify-end gap-1 text-pending">
                        <Clock aria-hidden="true" className="size-4 shrink-0" />
                        <span className="sr-only">Vence em </span>
                        {timeLeft(booking.expiresAt, now)}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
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
