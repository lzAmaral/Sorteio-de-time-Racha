import type { Arena } from "@racha/contracts";
import { formatWeekly } from "@racha/core";
import type { Weekday } from "@racha/core";
import { useState } from "react";
import { DeleteRecurring } from "@/features/agenda/booking-detail";
import { BookingForm, WeeklyCreated } from "@/features/agenda/booking-form";
import type { WeeklyResult } from "@/features/agenda/booking-form";
import { capitalized } from "@/features/agenda/model";
import { Sheet } from "@/features/agenda/sheet";

export interface Recurring {
  id: string;
  customerName: string;
  courtId: string;
  priceCents: number | null;
  /** Dia da semana da noite em que a quadra abriu. */
  weekday: Weekday;
  /** "19h às 20h30". */
  hours: string;
}

export type OpenedRecurring =
  | { kind: "form" }
  | { kind: "created"; result: WeeklyResult }
  | { kind: "delete"; item: Recurring };

export interface RecurringSheetProps {
  accountId: string;
  arena: Arena;
  today: string;
  now: number;
  opened: OpenedRecurring | null;
  onOpen: (opened: OpenedRecurring | null) => void;
  onCreated: (result: WeeklyResult) => void;
  onDeleted: (id: string) => void;
}

/** Criar e excluir horário fixo no cadastro, com as mesmas peças da agenda. */
export function RecurringSheet({
  accountId,
  arena,
  today,
  now,
  opened,
  onOpen,
  onCreated,
  onDeleted,
}: RecurringSheetProps) {
  // Mantém o conteúdo enquanto a folha desce.
  const [shown, setShown] = useState(opened);
  if (opened && opened !== shown) setShown(opened);
  const close = () => onOpen(null);

  return (
    <Sheet isOpen={opened !== null} isForm={shown?.kind === "form"} onClose={close}>
      {shown?.kind === "form" && (
        <BookingForm
          accountId={accountId}
          arena={arena}
          today={today}
          now={now}
          start={{ courtId: arena.courts[0]!.id, date: today, startsAt: null }}
          onlyWeekly
          onSaved={(result) => {
            if (result.kind !== "weekly") return;
            onCreated(result);
            // A lista já mostra que deu certo; só o que ficou de fora precisa ser dito.
            onOpen(result.skipped > 0 ? { kind: "created", result } : null);
          }}
        />
      )}
      {shown?.kind === "created" && <WeeklyCreated result={shown.result} onClose={close} />}
      {shown?.kind === "delete" && (
        <DeleteRecurring
          recurringId={shown.item.id}
          customerName={shown.item.customerName}
          title={`${capitalized(formatWeekly(shown.item.weekday))}, ${shown.item.hours}`}
          onBack={close}
          onDeleted={() => onDeleted(shown.item.id)}
        />
      )}
    </Sheet>
  );
}
