import type { Account, Agenda, Arena, Booking } from "@racha/contracts";
import { formatTimeRange, formatWeekly, weekdayOf } from "@racha/core";
import { useEffect, useState } from "react";
import { toast, Toaster } from "@/components/ui/toast";
import { centsText } from "@/features/quadra/cadastro/price-editor";
import { formatPhone } from "@/features/quadra/format";
import { ArenaMenu } from "./arena-menu";
import { BookingDetail, DeleteRecurring } from "./booking-detail";
import { BookingForm, WeeklyCreated } from "./booking-form";
import type { FormResult, FormStart } from "./booking-form";
import { useBooking } from "./data";
import { capitalized, dateOf, statusNow } from "./model";
import { forgetRelease, sendRelease, useReleases } from "./releases";
import type { Release } from "./releases";
import { Sheet } from "./sheet";

/** O que está aberto por cima da agenda. */
export type Opened =
  | { kind: "booking"; booking: Booking }
  | { kind: "form"; start: FormStart }
  | { kind: "menu" };

export interface SheetsProps {
  account: Account;
  arena: Arena;
  agenda: Agenda | undefined;
  today: string;
  now: number;
  opened: Opened | null;
  onOpen: (opened: Opened | null) => void;
  /** Reserva lançada: a agenda vai até ela. */
  onCreated: (booking: Booking) => void;
}

/**
 * Tudo o que abre por cima da agenda. Vem em um arquivo separado, buscado logo depois de o dia
 * aparecer: folha, formulário e validação pesam mais do que a agenda inteira.
 */
export function Sheets(props: SheetsProps) {
  const { opened, onOpen } = props;
  // Mantém o conteúdo enquanto a folha desce.
  const [shown, setShown] = useState(opened);
  if (opened && opened !== shown) setShown(opened);

  return (
    <Toaster>
      <UndoToasts openedId={opened?.kind === "booking" ? opened.booking.id : undefined} />
      <Sheet isOpen={opened !== null} isForm={shown?.kind === "form"} onClose={() => onOpen(null)}>
        {shown && <Content {...props} opened={shown} />}
      </Sheet>
    </Toaster>
  );
}

function Content({ opened, ...props }: SheetsProps & { opened: Opened }) {
  const { account, arena, today, now, onOpen, onCreated } = props;
  const [weekly, setWeekly] = useState<Extract<FormResult, { kind: "weekly" }>>();
  switch (opened.kind) {
    case "menu":
      return <ArenaMenu account={account} arena={arena} />;
    case "booking":
      return <OpenBooking key={opened.booking.id} {...props} snapshot={opened.booking} />;
    case "form":
      return weekly ? (
        <WeeklyCreated result={weekly} onClose={() => onOpen(null)} />
      ) : (
        <BookingForm
          accountId={account.id}
          arena={arena}
          today={today}
          now={now}
          start={opened.start}
          onSaved={(result) => (result.kind === "weekly" ? setWeekly(result) : onCreated(result.booking))}
        />
      );
  }
}

function OpenBooking({
  arena,
  agenda,
  today,
  now,
  onOpen,
  snapshot,
}: Omit<SheetsProps, "opened"> & { snapshot: Booking }) {
  const releases = useReleases();
  const latest = useBooking(arena.id, snapshot, agenda) ?? snapshot;
  const booking = statusNow(latest, now, releases);
  const [isDeleting, setDeleting] = useState(false);

  if (isDeleting) {
    return (
      <DeleteRecurring
        recurringId={booking.recurringBookingId!}
        customerName={booking.customerName}
        title={`${capitalized(formatWeekly(weekdayOf(dateOf(arena, booking))))}, ${formatTimeRange(booking)}`}
        onBack={() => setDeleting(false)}
      />
    );
  }
  return (
    <BookingDetail
      arena={arena}
      booking={booking}
      releaseItem={releases.find(({ bookingId }) => bookingId === booking.id)}
      today={today}
      now={now}
      onDeleteRecurring={() => setDeleting(true)}
      onRebook={({ courtId, startsAt, endsAt, customerName, customerPhone, priceCents }) =>
        onOpen({
          kind: "form",
          start: {
            courtId,
            date: dateOf(arena, booking),
            startsAt,
            durationMinutes: (endsAt - startsAt) / 60_000,
            customerName,
            customerPhone: customerPhone ? formatPhone(customerPhone) : "",
            price: centsText(priceCents),
          },
        })
      }
    />
  );
}

/** "Desfazer" para quem recusou e já fechou a folha. Com ela aberta, o botão está lá. */
function UndoToasts({ openedId }: { openedId: string | undefined }) {
  return useReleases()
    .filter(({ state, bookingId }) => state === "waiting" && bookingId !== openedId)
    .map(({ bookingId, to }) => <UndoToast key={bookingId} bookingId={bookingId} to={to} />);
}

function UndoToast({ bookingId, to }: Pick<Release, "bookingId" | "to">) {
  useEffect(() => {
    // O tempo é o do envio. Fechar no X é não querer desfazer: envia na hora.
    let isOver = false;
    const id = toast.add({
      title: to === "recusada" ? "Pedido recusado" : "Reserva cancelada",
      timeout: 0,
      onClose: () => {
        if (!isOver) void sendRelease(bookingId);
      },
      actionProps: { children: "Desfazer", onClick: () => forgetRelease(bookingId) },
    });
    return () => {
      isOver = true;
      toast.close(id);
    };
  }, [bookingId, to]);
  return null;
}
