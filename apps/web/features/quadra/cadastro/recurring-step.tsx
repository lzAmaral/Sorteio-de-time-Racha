"use client";

import type { Arena, Booking } from "@racha/contracts";
import {
  addDays,
  formatCents,
  formatHours,
  formatTimeRange,
  formatWeekly,
  occupiesCourt,
  weekdayOf,
} from "@racha/core";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { WeeklyResult } from "@/features/agenda/booking-form";
import { useNow } from "@/features/agenda/clock";
import { useAgenda, WINDOW_DAYS } from "@/features/agenda/data";
import { LazySheet } from "@/features/agenda/lazy-sheet";
import { capitalized, courtName, dateOf, todayOf } from "@/features/agenda/model";
import { messageOf } from "@/lib/api";
import type { OpenedRecurring, Recurring } from "./recurring-sheet";
import { RemoveButton } from "./remove-button";
import { StepForm } from "./step-form";
import type { StepProps } from "./use-step-form";

const loadSheet = () => import("./recurring-sheet").then(({ RecurringSheet }) => RecurringSheet);

/**
 * Quem joga toda semana. Entra antes de publicar, para a página não mostrar como livre o que
 * já está ocupado. É opcional, e cada um é gravado na hora em que é criado.
 */
export function RecurringStep({ accountId, arena, isEditing, onDone, onBack }: StepProps) {
  const now = useNow();
  const today = todayOf(arena!.courts, now);
  const { items, error, isLoading, reload, remember, forget } = useRecurring(arena!, today);
  const [opened, setOpened] = useState<OpenedRecurring | null>(null);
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
        <div className="grid gap-6">
          {items === undefined &&
            (error === undefined ? (
              <div role="status" aria-label="Carregando" className="h-26 rounded-lg bg-muted" />
            ) : (
              <Alert variant="destructive" title="Não deu para ver os que você já criou">
                {messageOf(error)}
                <Button
                  type="button"
                  variant="link"
                  className="my-0 flex"
                  disabled={isLoading}
                  onClick={reload}
                >
                  {isLoading ? "Tentando…" : "Tentar de novo"}
                </Button>
              </Alert>
            ))}
          {items !== undefined && items.length > 0 && (
            <ul className="grid gap-2">
              {items.map((item) => (
                <li key={item.id} className="flex items-center gap-3 rounded-lg border px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {capitalized(formatWeekly(item.weekday))}, {item.hours}
                    </p>
                    <p className="wrap-anywhere text-muted-foreground">
                      {[
                        arena!.courts.length > 1 && courtName(arena!, item.courtId),
                        item.priceCents !== null && formatCents(item.priceCents, { short: true }),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <p className="wrap-anywhere">{item.customerName}</p>
                  </div>
                  <RemoveButton
                    label={`Excluir o horário fixo de ${item.customerName}`}
                    onClick={() => setOpened({ kind: "delete", item })}
                  >
                    Excluir
                  </RemoveButton>
                </li>
              ))}
            </ul>
          )}
          <Button type="button" size="lg" variant="outline" onClick={() => setOpened({ kind: "form" })}>
            Adicionar horário fixo
          </Button>
        </div>
      </StepForm>

      {/* Fora do formulário do passo: um formulário não pode ficar dentro de outro. */}
      <LazySheet
        load={loadSheet}
        isOpen={opened !== null}
        onClose={() => setOpened(null)}
        props={{
          accountId,
          arena: arena!,
          today,
          now,
          opened,
          onOpen: setOpened,
          onCreated: remember,
          onDeleted: forget,
        }}
      />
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
    remember: ({ id, body }: WeeklyResult) =>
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
  return formatHours(time, endTime);
};

/** De segunda a domingo. */
const byWeek = (a: Recurring, b: Recurring) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7);
