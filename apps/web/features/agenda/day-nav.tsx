import type { DayPeriod, PeriodSummary } from "@racha/core";
import { addDays, formatDate } from "@racha/core";
import { cn } from "cn";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WINDOW_DAYS } from "./data";

export type View = "dia" | "semana";

/** "22/12", sem o dia da semana. */
const shortDate = (date: string) => formatDate(date).split(", ")[1]!;

/** Trocar de dia com um toque, voltar para hoje e abrir a semana. */
export function DayNav({
  view,
  date,
  firstDay,
  today,
  onView,
  onDate,
}: {
  view: View;
  date: string;
  /** Primeiro dia da semana mostrada. */
  firstDay: string;
  today: string;
  onView: (view: View) => void;
  onDate: (date: string) => void;
}) {
  const isWeek = view === "semana";
  const step = isWeek ? WINDOW_DAYS : 1;
  const label = isWeek
    ? `${shortDate(firstDay)} a ${shortDate(addDays(firstDay, WINDOW_DAYS - 1))}`
    : date === today
      ? `Hoje, ${shortDate(date)}`
      : formatDate(date);
  const isToday = isWeek ? firstDay === today : date === today;

  return (
    <div className="-mx-2 flex items-center">
      <Button
        size="icon"
        variant="ghost"
        aria-label={isWeek ? "Semana anterior" : "Dia anterior"}
        onClick={() => onDate(addDays(isWeek ? firstDay : date, -step))}
      >
        <ChevronLeft className="size-5" />
      </Button>
      <div className="relative min-w-0">
        <h2
          aria-live="polite"
          className={cn(
            "flex h-11 items-center gap-0.5 text-lg font-semibold whitespace-nowrap tabular-nums first-letter:uppercase",
            isWeek && "px-1",
          )}
        >
          <span className="first-letter:uppercase">{label}</span>
          {!isWeek && <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
        </h2>
        {!isWeek && (
          // O calendário do próprio celular, por cima do nome do dia.
          <input
            type="date"
            aria-label="Escolher o dia"
            value={date}
            onChange={({ target }) => target.value && onDate(target.value)}
            onClick={({ currentTarget }) => openPicker(currentTarget)}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        )}
      </div>
      <Button
        size="icon"
        variant="ghost"
        aria-label={isWeek ? "Próxima semana" : "Próximo dia"}
        onClick={() => onDate(addDays(isWeek ? firstDay : date, step))}
      >
        <ChevronRight className="size-5" />
      </Button>
      <div className="ml-auto flex items-center">
        {!isToday && (
          <Button variant="ghost" className="px-2 text-link" onClick={() => onDate(today)}>
            Hoje
          </Button>
        )}
        <Button variant="ghost" className="px-2 text-link" onClick={() => onView(isWeek ? "dia" : "semana")}>
          {isWeek ? "Ver dia" : "Semana"}
        </Button>
      </div>
    </div>
  );
}

/** No computador, clicar no texto da data não abre o calendário sozinho. */
function openPicker(input: HTMLInputElement) {
  try {
    input.showPicker();
  } catch {
    // Navegador antigo: o campo ainda aceita a data digitada.
  }
}

export const PERIOD_NAME: Record<DayPeriod, string> = {
  manha: "Manhã",
  tarde: "Tarde",
  noite: "Noite",
};

export const freeLabel = (free: number) =>
  free === 0 ? "Lotada" : free === 1 ? "1 livre" : `${free} livres`;

/** A resposta de "tem horário hoje à noite?", somando as quadras. Tocar leva até lá. */
export function PeriodBar({
  periods,
  onPick,
}: {
  periods: readonly PeriodSummary[];
  onPick: (period: PeriodSummary) => void;
}) {
  return (
    <ul className="flex gap-2">
      {periods.map((summary) => (
        <li key={summary.period} className="min-w-0 flex-1">
          <button
            type="button"
            disabled={summary.firstFreeAt === null}
            onClick={() => onPick(summary)}
            className={cn(
              "flex min-h-12 w-full items-center justify-center gap-x-2 rounded-lg border px-2 py-1 leading-tight transition-colors outline-none hover:border-input focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:border-transparent disabled:bg-muted",
              periods.length > 1 && "flex-col",
            )}
          >
            <span className="text-sm text-muted-foreground">{PERIOD_NAME[summary.period]}</span>
            <span className={cn("tabular-nums", summary.free > 0 && "font-semibold")}>
              {freeLabel(summary.free)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
