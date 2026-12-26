import type { Agenda, Arena } from "@racha/contracts";
import { firstName, occupiesCourt } from "@racha/core";
import { useEffect } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { messageOf } from "@/lib/api";
import { useBooking } from "./data";
import { capitalized, whenOf } from "./model";
import { forgetRelease, sendRelease, useReleases } from "./releases";
import type { Release } from "./releases";

/** Recusas e cancelamentos que não chegaram ao servidor, desta visita ou da anterior. */
export function UnsentReleases(props: { arena: Arena; agenda: Agenda | undefined; today: string }) {
  return useReleases()
    .filter(({ state }) => state === "failed")
    .map((item) => <Unsent key={item.bookingId} item={item} {...props} />);
}

function Unsent({
  item,
  arena,
  agenda,
  today,
}: {
  item: Release;
  arena: Arena;
  agenda: Agenda | undefined;
  today: string;
}) {
  const { bookingId, startsAt, to, error } = item;
  const booking = useBooking(arena.id, { id: bookingId, startsAt }, agenda);
  // O envio tinha chegado, só a resposta se perdeu.
  const isDone = booking !== undefined && !occupiesCourt(booking.status);
  useEffect(() => {
    if (isDone) forgetRelease(bookingId);
  }, [isDone, bookingId]);
  if (!booking || isDone) return null;

  const { day, hours } = whenOf(arena, booking, today);
  const isRequest = to === "recusada";
  return (
    <Alert
      variant="destructive"
      title={`${isRequest ? "O pedido" : "A reserva"} de ${firstName(booking.customerName)} ainda não foi ${
        isRequest ? "recusado" : "cancelada"
      }`}
    >
      <p>
        {capitalized(day)}, {hours}. {error ? messageOf(error) : "O envio não terminou."}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Button variant="outline" onClick={() => void sendRelease(bookingId)}>
          {isRequest ? "Recusar agora" : "Cancelar agora"}
        </Button>
        <Button variant="link" onClick={() => forgetRelease(bookingId)}>
          Manter
        </Button>
      </div>
    </Alert>
  );
}
