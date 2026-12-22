import type { Availability, PublicArena } from "@racha/contracts";
import { addDays, formatCents, formatDate, formatTime, utcToLocal } from "@racha/core";
import { MapPin } from "lucide-react";
import { useId } from "react";
import { Option, OptionGroup } from "@/components/ui/option";

/*
 * A página da quadra como o cliente vê. Só desenha: recebe tudo por propriedade, sem buscar
 * nada nem guardar estado. A prévia do painel calcula os horários no navegador; a página
 * pública (T06) usa os da API. Vai para a página pública: do contrato, só `import type`.
 */

export type Start = Availability["courts"][number]["starts"][number];
export type Duration = Availability["durationMinutes"];

/** As durações que o contrato aceita na página pública. */
export const DURATIONS: readonly Duration[] = [60, 90, 120, 150, 180];

export interface BookingChoice {
  /** Dia de funcionamento, "AAAA-MM-DD". */
  date: string;
  courtId: string;
  durationMinutes: Duration;
  /** Nulo enquanto a pessoa não escolheu. */
  startsAt: number | null;
}

export function ArenaPage({
  arena,
  today,
  days,
  choice,
  onChange,
  starts,
  emptyMessage = "Nenhum horário livre neste dia.",
}: {
  arena: Pick<PublicArena, "name" | "city" | "address" | "cancellationPolicy" | "courts">;
  /** Data de hoje no relógio da quadra. */
  today: string;
  days: readonly string[];
  choice: BookingChoice;
  onChange: (change: Partial<BookingChoice>) => void;
  /** Inícios livres da quadra, no dia e na duração escolhidos. Nulo enquanto carrega. */
  starts: readonly Start[] | null;
  emptyMessage?: string;
}) {
  const id = useId();
  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl leading-tight font-semibold tracking-tight break-words">
          {arena.name}
        </h1>
        <p className="mt-1.5 flex gap-1.5 text-muted-foreground">
          <MapPin aria-hidden="true" className="mt-1 size-4 shrink-0" />
          <span className="min-w-0 break-words">
            {[arena.address, arena.city].filter(Boolean).join(", ")}
          </span>
        </p>
      </header>

      <OptionGroup legend="Dia" scroll>
        {days.map((date) => (
          <Option
            key={date}
            name={`${id}-dia`}
            checked={date === choice.date}
            onChange={() => onChange({ date })}
            description={date.slice(8) + "/" + date.slice(5, 7)}
          >
            {dayName(date, today)}
          </Option>
        ))}
      </OptionGroup>

      {arena.courts.length > 1 && (
        <OptionGroup legend="Quadra" scroll>
          {arena.courts.map((court) => (
            <Option
              key={court.id}
              name={`${id}-quadra`}
              checked={court.id === choice.courtId}
              onChange={() => onChange({ courtId: court.id })}
              className="max-w-60"
            >
              <span className="line-clamp-2 break-words">{court.name}</span>
            </Option>
          ))}
        </OptionGroup>
      )}

      <OptionGroup legend="Quanto tempo" scroll>
        {DURATIONS.map((minutes) => (
          <Option
            key={minutes}
            name={`${id}-duracao`}
            checked={minutes === choice.durationMinutes}
            onChange={() => onChange({ durationMinutes: minutes })}
          >
            {durationName(minutes)}
          </Option>
        ))}
      </OptionGroup>

      <OptionGroup legend="Horário" aria-busy={starts === null}>
        {starts === null &&
          Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-13 basis-[calc((100%-1rem)/3)] animate-pulse rounded-lg bg-muted" />
          ))}
        {starts?.length === 0 && (
          <p className="w-full rounded-lg bg-muted px-3 py-4 text-center text-muted-foreground">
            {emptyMessage}
          </p>
        )}
        {starts &&
          periodsOf(starts, choice.date).map(({ name, starts }) => (
            <Period key={name} name={name}>
              {starts.map((start) => (
                <Option
                  key={start.startsAt}
                  name={`${id}-horario`}
                  checked={start.startsAt === choice.startsAt}
                  onChange={() => onChange({ startsAt: start.startsAt })}
                  description={formatCents(start.priceCents, { short: true })}
                  className="basis-[calc((100%-1rem)/3)]"
                >
                  {start.time.replace(":", "h")}
                </Option>
              ))}
            </Period>
          ))}
      </OptionGroup>

      <section className="border-t pt-5">
        <h2 className="font-semibold">Regras da quadra</h2>
        <p className="mt-1.5 text-muted-foreground">
          A reserva só vale depois que a quadra confirmar.
        </p>
        {arena.cancellationPolicy && (
          <p className="mt-1.5 break-words whitespace-pre-line text-muted-foreground">
            {arena.cancellationPolicy}
          </p>
        )}
      </section>
    </div>
  );
}

/** Valor e horário escolhidos, para a barra de baixo. */
export function BookingSummary({ start, today }: { start: Start | undefined; today: string }) {
  if (!start) return <p className="text-muted-foreground">Escolha um horário</p>;
  const end = utcToLocal(start.endsAt);
  return (
    <div className="leading-tight">
      <p className="text-xl font-semibold tabular-nums">{formatCents(start.priceCents)}</p>
      <p className="text-sm text-muted-foreground tabular-nums">
        {start.date === today ? "hoje" : formatDate(start.date)}, {formatTime(start.time)} às{" "}
        {formatTime(end.time)}
      </p>
    </div>
  );
}

function Period({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <>
      <p className="mt-1 w-full text-sm text-muted-foreground first:mt-0">{name}</p>
      {children}
    </>
  );
}

/** Separa por período. A madrugada vem no fim, com a data dela: no calendário já é outro dia. */
function periodsOf(starts: readonly Start[], date: string) {
  const late = starts.find((start) => start.date !== date);
  return [
    { name: "Manhã", starts: starts.filter((s) => s.date === date && s.time < "12:00") },
    {
      name: "Tarde",
      starts: starts.filter((s) => s.date === date && s.time >= "12:00" && s.time < "18:00"),
    },
    { name: "Noite", starts: starts.filter((s) => s.date === date && s.time >= "18:00") },
    {
      name: `Depois da meia-noite${late ? ` (já é ${formatDate(late.date)})` : ""}`,
      starts: starts.filter((s) => s.date !== date),
    },
  ].filter((period) => period.starts.length > 0);
}

function dayName(date: string, today: string): string {
  if (date === today) return "hoje";
  if (date === addDays(today, 1)) return "amanhã";
  return formatDate(date).split(",")[0]!;
}

const durationName = (minutes: number) =>
  `${Math.floor(minutes / 60)}h${minutes % 60 ? minutes % 60 : ""}`;
