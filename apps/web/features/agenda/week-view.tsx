import { DAY_PERIODS, formatDate } from "@racha/core";
import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import { freeLabel, PERIOD_NAME } from "./day-nav";
import type { DaySummary } from "./model";

/**
 * A semana responde "em que dia tem vaga?". Sete colunas de blocos em 360 px não dariam para
 * ler: aqui é uma linha por dia, com o que sobrou livre em cada parte dele. Tocar abre o dia.
 */
export function WeekView({
  days,
  today,
  onPick,
}: {
  days: readonly DaySummary[];
  today: string;
  onPick: (date: string) => void;
}) {
  const shown = DAY_PERIODS.filter((name) =>
    days.some(({ periods }) => periods.some(({ period }) => period === name)),
  );
  return (
    <div className="-mx-4">
      {shown.length > 0 && (
        <div aria-hidden="true" className="flex border-b px-4 pb-1.5 text-sm text-muted-foreground">
          <span className="w-24 shrink-0" />
          {shown.map((name) => (
            <span key={name} className="flex-1 text-center">
              {PERIOD_NAME[name]}
            </span>
          ))}
          <span className="w-5 shrink-0" />
        </div>
      )}
      <ul className="divide-y border-b">
        {days.map(({ date, periods, count, isClosed }) => (
          <li key={date}>
            <button
              type="button"
              onClick={() => onPick(date)}
              className="flex min-h-15 w-full items-center px-4 py-2 text-left leading-snug transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <span className="w-24 shrink-0">
                <span className="block font-semibold tabular-nums first-letter:uppercase">
                  {date === today ? "Hoje" : formatDate(date)}
                </span>
                <span className="block text-sm text-muted-foreground">
                  {count === 0 ? "sem reserva" : count === 1 ? "1 reserva" : `${count} reservas`}
                </span>
              </span>
              {isClosed ? (
                <span className="flex-1 text-center text-muted-foreground">Fechado</span>
              ) : (
                shown.map((name) => {
                  const summary = periods.find(({ period }) => period === name);
                  return (
                    <span
                      key={name}
                      className={cn(
                        "flex-1 text-center tabular-nums",
                        summary && summary.free > 0 ? "font-semibold" : "text-muted-foreground",
                      )}
                    >
                      {summary && <span className="sr-only">{PERIOD_NAME[name]}: </span>}
                      {summary ? freeLabel(summary.free) : "–"}
                    </span>
                  );
                })
              )}
              <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
