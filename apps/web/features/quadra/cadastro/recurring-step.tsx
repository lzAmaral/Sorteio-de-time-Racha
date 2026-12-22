"use client";

import type { Arena, Booking } from "@racha/contracts";
import {
  addDays,
  formatCents,
  formatTime,
  formatTimeRange,
  formatWeekly,
  occupiesCourt,
  weekdayOf,
} from "@racha/core";
import type { Weekday } from "@racha/core";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { DeleteRecurring } from "@/features/agenda/booking-detail";
import { BookingForm, WeeklyCreated } from "@/features/agenda/booking-form";
import type { FormResult } from "@/features/agenda/booking-form";
import { useNow } from "@/features/agenda/clock";
import { useAgenda, WINDOW_DAYS } from "@/features/agenda/data";
import { capitalized, courtName, dateOf, todayOf } from "@/features/agenda/model";
import { Sheet } from "@/features/agenda/sheet";
import { messageOf } from "@/lib/api";
import { StepForm } from "./step-form";
import type { StepProps } from "./use-step-form";

interface Recurring {
  id: string;
  customerName: string;
  courtId: string;
  priceCents: number | null;
  /** Dia da semana da noite em que a quadra abriu. */
  weekday: Weekday;
  /** "19h às 20h30". */
  hours: string;
}

type Opened =
  | { kind: "form" }
  | { kind: "created"; result: Extract<FormResult, { kind: "weekly" }> }
  | { kind: "delete"; item: Recurring };

/**
 * Quem joga toda semana. Entra antes de publicar, para a página não mostrar como livre o que
 * já está ocupado. É opcional, e cada um é gravado na hora em que é criado.
 */
export function RecurringStep({ accountId, arena, isEditing, onDone, onBack }: StepProps) {
  const now = useNow();
  const today = todayOf(arena!.courts, now);
  const { items, error, isLoading, reload, remember, forget } = useRecurring(arena!, today);
  const [opened, setOpened] = useState<Opened | null>(null);
  // Mantém o conteúdo enquanto a folha desce.
  const [shown, setShown] = useState(opened);
  if (opened && opened !== shown) setShown(opened);
  const form = useForm();
  const isEmpty = items !== undefined && items.length === 0;

  return (
    <>
      <StepForm
        step="mensalistas"
        title={isEditing ? "Horários fixos" : "Já tem horário fixo?"}
        intro="Quem joga toda semana no mesmo horário. Assim a sua página não mostra como livre o que já está ocupado."
        form={form}
        isEditing={isEditing}
        submitLabel={isEmpty ? "Não tenho, continuar" : "Continuar"}
        editLabel="Pronto"
        onBack={onBack}
        onSave={async () => onDone()}
      >
        <div className="grid gap-4">
          {items === undefined &&
            (error === undefined ? (
              <div role="status" aria-label="Carregando" className="h-16 animate-pulse rounded-lg bg-muted" />
            ) : (
              <p className="rounded-lg bg-muted px-3 py-2.5">
                Não deu para ver os que você já criou. {messageOf(error)}{" "}
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={reload}
                  className="relative font-medium text-link underline underline-offset-4 after:absolute after:-inset-x-2 after:-inset-y-3"
                >
                  {isLoading ? "Tentando…" : "Tentar de novo"}
                </button>
              </p>
            ))}
          {items !== undefined && items.length > 0 && (
            <ul className="divide-y border-y">
              {items.map((item) => (
                <li key={item.id} className="flex items-center gap-2 py-2.5">
                  <div className="min-w-0 flex-1 leading-snug">
                    <p className="font-semibold tabular-nums">
                      {capitalized(formatWeekly(item.weekday))}, {item.hours}
                    </p>
                    <p className="wrap-anywhere text-muted-foreground">
                      {[
                        item.customerName,
                        arena!.courts.length > 1 && courtName(arena!, item.courtId),
                        item.priceCents !== null && formatCents(item.priceCents, { short: true }),
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="-mr-2.5"
                    aria-label={`Excluir o horário fixo de ${item.customerName}`}
                    onClick={() => setOpened({ kind: "delete", item })}
                  >
                    <X className="size-5" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <Button type="button" size="lg" variant="outline" onClick={() => setOpened({ kind: "form" })}>
            <Plus /> {items?.length ? "Adicionar outro" : "Adicionar horário fixo"}
          </Button>
        </div>
      </StepForm>

      {/* Fora do formulário do passo: um formulário não pode ficar dentro de outro. */}
      <Sheet isOpen={opened !== null} isForm={shown?.kind === "form"} onClose={() => setOpened(null)}>
        {shown?.kind === "form" && (
          <BookingForm
            accountId={accountId}
            arena={arena!}
            today={today}
            now={now}
            start={{ courtId: arena!.courts[0]!.id, date: today, startsAt: null }}
            onlyWeekly
            onSaved={(result) => {
              if (result.kind !== "weekly") return;
              remember(result);
              // A lista já mostra que deu certo; só o que ficou de fora precisa ser dito.
              setOpened(result.skipped > 0 ? { kind: "created", result } : null);
            }}
          />
        )}
        {shown?.kind === "created" && (
          <WeeklyCreated result={shown.result} onClose={() => setOpened(null)} />
        )}
        {shown?.kind === "delete" && (
          <DeleteRecurring
            recurringId={shown.item.id}
            customerName={shown.item.customerName}
            title={`${capitalized(formatWeekly(shown.item.weekday))}, ${shown.item.hours}`}
            onBack={() => setOpened(null)}
            onDeleted={() => forget(shown.item.id)}
          />
        )}
      </Sheet>
    </>
  );
}

/**
 * Nenhuma rota lista os horários fixos: eles saem das reservas das próximas duas semanas, e
 * os criados agora entram na hora.
 */
function useRecurring(arena: Arena, today: string) {
  const thisWeek = useAgenda(arena.id, today);
  const nextWeek = useAgenda(arena.id, addDays(today, WINDOW_DAYS));
  const [created, setCreated] = useState<readonly Recurring[]>([]);
  const [deleted, setDeleted] = useState<readonly string[]>([]);

  const isLoaded = thisWeek.agenda !== undefined && nextWeek.agenda !== undefined;
  const found = new Map<string, Recurring>();
  for (const booking of [...(thisWeek.agenda?.bookings ?? []), ...(nextWeek.agenda?.bookings ?? [])]) {
    const id = booking.recurringBookingId;
    // Excluir o fixo cancela as datas que faltam: as canceladas não provam que ele existe.
    if (id !== null && occupiesCourt(booking.status) && booking.startsAt > Date.now()) {
      found.set(id, fromBooking(arena, booking, id));
    }
  }
  for (const item of created) if (!found.has(item.id)) found.set(item.id, item);
  deleted.forEach((id) => found.delete(id));

  return {
    items: isLoaded || found.size > 0 ? [...found.values()].sort(byWeek) : undefined,
    error: thisWeek.error ?? nextWeek.error,
    isLoading: thisWeek.isLoading || nextWeek.isLoading,
    reload: () => {
      thisWeek.reload();
      nextWeek.reload();
    },
    remember: ({ id, body }: Extract<FormResult, { kind: "weekly" }>) =>
      setCreated((list) => [
        ...list,
        {
          id,
          customerName: body.customerName,
          courtId: body.courtId,
          priceCents: body.priceCents ?? null,
          weekday: body.weekday,
          hours: hoursOf(body.time, body.durationMinutes),
        },
      ]),
    forget: (id: string) => setDeleted((list) => [...list, id]),
  };
}

const fromBooking = (arena: Arena, booking: Booking, id: string): Recurring => ({
  id,
  customerName: booking.customerName,
  courtId: booking.courtId,
  priceCents: booking.priceCents,
  weekday: weekdayOf(dateOf(arena, booking)),
  hours: formatTimeRange(booking),
});

const hoursOf = (time: string, minutes: number) => {
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  const end = hour * 60 + minute + minutes;
  const endTime = [Math.floor(end / 60) % 24, end % 60].map((n) => String(n).padStart(2, "0")).join(":");
  return `${formatTime(time)} às ${formatTime(endTime)}`;
};

/** De segunda a domingo. */
const byWeek = (a: Recurring, b: Recurring) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7);
