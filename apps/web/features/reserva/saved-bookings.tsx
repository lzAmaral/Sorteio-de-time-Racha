import { formatTime, utcToLocal } from "@racha/core";
import { ChevronRight, Ticket } from "lucide-react";
import type { SavedBooking } from "./device";
import { dayLabel } from "./labels";

/**
 * As reservas feitas neste aparelho, para quem fechou a aba e perdeu o link. Sem a situação:
 * ela pode ter mudado, e só a página da reserva sabe.
 */
export function SavedBookings({ bookings }: { bookings: readonly SavedBooking[] }) {
  if (bookings.length === 0) return null;
  return (
    <nav aria-label="Suas reservas" className="-mx-4 mb-5 border-b">
      {bookings.map(({ token, courtName, startsAt }) => {
        const { date, time } = utcToLocal(startsAt);
        return (
          <a
            key={token}
            href={`/reserva/${token}`}
            className="flex min-h-14 items-center gap-3 border-t px-4 py-2 transition-colors outline-none first:border-t-0 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <Ticket aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 leading-snug">
              <span className="block font-medium">
                Sua reserva: {dayLabel(date)}, {formatTime(time)}
              </span>
              <span className="block truncate text-sm text-muted-foreground">{courtName}</span>
            </span>
            <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
          </a>
        );
      })}
    </nav>
  );
}
