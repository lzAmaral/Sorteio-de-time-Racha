import type { AgendaSpan } from "@racha/core";
import { cn } from "cn";
import { countFree, countText, freeText, longDay } from "./model";
import type { DaySummary } from "./model";

/**
 * A semana de uma quadra responde "em que dia tem vaga?". Sete colunas de blocos em 360 px não
 * dariam para ler: aqui é uma faixa por dia, com o que sobrou livre em cada parte dele. Tocar
 * abre o dia.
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
  return (
    <ul className="-mx-4">
      {days.map((day) => {
        const free = day.isClosed ? "Fechada" : freeText(day);
        return (
          <li key={day.date} className="border-b border-divider last:border-b-0">
            <button
              type="button"
              onClick={() => onPick(day.date)}
              className="grid w-full cursor-pointer gap-2 px-4 py-3 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-muted-pressed"
            >
              <span className="flex flex-wrap justify-between gap-x-3">
                <span className="font-semibold">{longDay(day.date, today)}</span>
                <span className="text-muted-foreground">{countText(day)}</span>
              </span>
              {day.spans.length > 0 && <DaySpans spans={day.spans} />}
              {free && (
                <span
                  className={cn(
                    "font-semibold",
                    countFree(day) > 0 ? "text-success" : "text-muted-foreground",
                  )}
                >
                  {free}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const SPAN_COLOR: Record<AgendaSpan["kind"], string> = {
  livre: "border border-success bg-success-bg",
  ocupado: "border border-muted-foreground bg-busy",
  pedido: "border border-dashed border-pending bg-pending-bg",
  fechado: "",
};

/** O dia desenhado, da abertura ao fechamento. O texto embaixo diz o mesmo. */
const DaySpans = ({ spans }: { spans: readonly AgendaSpan[] }) => (
  <span aria-hidden="true" className="flex h-5 gap-0.5">
    {spans.map(({ startsAt, endsAt, kind }) => (
      <span
        key={startsAt}
        className={cn("min-w-0 basis-0 rounded-[4px]", SPAN_COLOR[kind])}
        style={{ flexGrow: endsAt - startsAt }}
      />
    ))}
  </span>
);
