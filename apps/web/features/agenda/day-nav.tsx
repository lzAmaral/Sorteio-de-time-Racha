import { addDays, formatDate } from "@racha/core";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WINDOW_DAYS } from "./data";
import { capitalized, longDay } from "./model";

export type View = "dia" | "semana";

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
  const isToday = isWeek ? firstDay === today : date === today;

  return (
    <div className="-ml-3 flex items-center">
      <Button
        size="icon"
        variant="ghost"
        aria-label={isWeek ? "Semana anterior" : "Dia anterior"}
        onClick={() => onDate(addDays(isWeek ? firstDay : date, -step))}
      >
        <ChevronLeft />
      </Button>
      <div className="relative min-w-0">
        <h2 aria-live="polite" className="type-title flex h-11 items-center gap-1 whitespace-nowrap">
          {isWeek ? (
            <span className="truncate">
              <span className="sr-only">Semana de </span>
              {weekRange(firstDay)}
            </span>
          ) : (
            <>
              <span className="truncate">{isToday ? longDay(date, today) : capitalized(formatDate(date))}</span>
              <ChevronDown aria-hidden="true" className="size-5 shrink-0" />
            </>
          )}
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
        <ChevronRight />
      </Button>
      <div className="ml-auto flex shrink-0 items-center gap-4">
        {!isToday && (
          <Button variant="link" className="min-w-11" onClick={() => onDate(today)}>
            Hoje
          </Button>
        )}
        <Button variant="link" onClick={() => onView(isWeek ? "dia" : "semana")}>
          {isWeek ? "Ver dia" : "Semana"}
        </Button>
      </div>
    </div>
  );
}

/** "21 a 27/12" ou, virando o mês, "28/12 a 03/01". */
function weekRange(firstDay: string): string {
  const [first, last] = [firstDay, addDays(firstDay, WINDOW_DAYS - 1)].map(
    (date) => formatDate(date).split(", ")[1]!,
  ) as [string, string];
  const isSameMonth = first.slice(3) === last.slice(3);
  return `${isSameMonth ? first.slice(0, 2) : first} a ${last}`;
}

/** No computador, clicar no texto da data não abre o calendário sozinho. */
function openPicker(input: HTMLInputElement) {
  try {
    input.showPicker();
  } catch {
    // Navegador antigo: o campo ainda aceita a data digitada.
  }
}
