import type { HoursGroup, Weekday } from "@racha/core";
import { formatTime, formatWeekdays } from "@racha/core";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldDescription, FieldError } from "@/components/ui/field";
import { Separator } from "@/components/ui/separator";
import { TimeSelect } from "./time-select";
import { ALL_DAYS, WeekdayPicker } from "./weekday-picker";

/** O que quase toda quadra tem. Errar para menos só esconde horário; para mais, vende o que não existe. */
export const USUAL_HOURS: HoursGroup = { weekdays: ALL_DAYS, start: "18:00", end: "23:00" };

export interface HoursErrors {
  /** Do conjunto: um dia que invade o outro. */
  message?: string;
  groups: { weekdays?: string; end?: string }[];
}

/**
 * Dias e horas em que a quadra abre. Começa com um horário para a semana toda. Quem precisa
 * cria outro e toca nos dias dele: o dia muda de lugar, sem ficar em dois.
 */
export function HoursEditor({
  value,
  onChange,
  errors,
}: {
  value: HoursGroup[];
  onChange: (value: HoursGroup[]) => void;
  errors?: HoursErrors;
}) {
  const closed = ALL_DAYS.filter((day) => !value.some(({ weekdays }) => weekdays.includes(day)));

  const update = (index: number, change: Partial<HoursGroup>) =>
    onChange(value.map((group, i) => (i === index ? { ...group, ...change } : group)));

  function toggle(index: number, day: Weekday) {
    const wasOn = value[index]!.weekdays.includes(day);
    onChange(
      value.map((group, i) => {
        const others = group.weekdays.filter((other) => other !== day);
        return { ...group, weekdays: i === index && !wasOn ? [...others, day] : others };
      }),
    );
  }

  function add() {
    const model = value.at(-1)!;
    // O pedido mais comum é o fim de semana. Se ele já está separado, a pessoa escolhe os dias.
    const weekend = ([6, 0] as Weekday[]).filter((day) => value[0]!.weekdays.includes(day));
    const isFirstSplit = value.length === 1 && value[0]!.weekdays.length > weekend.length;
    const weekdays = isFirstSplit ? weekend : [];
    onChange([
      ...value.map((group) => ({
        ...group,
        weekdays: group.weekdays.filter((day) => !weekdays.includes(day)),
      })),
      { ...model, weekdays },
    ]);
  }

  /** Os dias voltam para o primeiro horário: tirar um horário não fecha a quadra. */
  function remove(index: number) {
    const { weekdays } = value[index]!;
    onChange(
      value
        .filter((_, i) => i !== index)
        .map((group, i) => (i === 0 ? { ...group, weekdays: [...group.weekdays, ...weekdays] } : group)),
    );
  }

  return (
    <div className="grid gap-5">
      {value.map((group, index) => {
        const { weekdays, start, end } = group;
        const error = errors?.groups[index];
        return (
          <div key={index} className="grid gap-4">
            {index > 0 && (
              <>
                <Separator />
                <div className="-my-1 flex items-center justify-between">
                  <h3 className="font-semibold">Outro horário</h3>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Tirar este horário"
                    onClick={() => remove(index)}
                  >
                    <X />
                  </Button>
                </div>
              </>
            )}
            <WeekdayPicker
              legend={index > 0 ? "Dias deste horário" : "Dias"}
              value={weekdays}
              onToggle={(day) => toggle(index, day)}
              error={error?.weekdays}
            />
            <div className="grid grid-cols-2 gap-3">
              <TimeSelect
                label="Abre"
                value={start}
                onChange={(next) =>
                  // Abrir depois da hora de fechar daria quase um dia inteiro aberto.
                  update(index, { start: next, end: end > start && end <= next ? "" : end === next ? "" : end })
                }
              />
              <TimeSelect
                label="Fecha"
                value={end}
                after={start}
                empty={end === "" ? "Escolha" : undefined}
                onChange={(next) => update(index, { end: next })}
                error={error?.end}
              />
            </div>
            {end !== "" && end <= start && end >= "06:00" && (
              <FieldDescription>Fecha às {formatTime(end)} do dia seguinte.</FieldDescription>
            )}
          </div>
        );
      })}

      {closed.length > 0 && closed.length < 7 && (
        <p className="text-muted-foreground">Fechada: {formatWeekdays(closed)}.</p>
      )}
      {errors?.message && <FieldError tabIndex={-1}>{errors.message}</FieldError>}

      <Button type="button" variant="outline" className="justify-self-start" onClick={add}>
        <Plus /> Outro horário em alguns dias
      </Button>
    </div>
  );
}
