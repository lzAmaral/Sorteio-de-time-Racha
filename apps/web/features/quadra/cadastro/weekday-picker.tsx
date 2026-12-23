import type { Weekday } from "@racha/core";
import { FieldError } from "@/components/ui/field";
import { Option, OptionGroup } from "@/components/ui/option";

const DAYS: { value: Weekday; short: string; name: string }[] = [
  { value: 1, short: "seg", name: "Segunda" },
  { value: 2, short: "ter", name: "Terça" },
  { value: 3, short: "qua", name: "Quarta" },
  { value: 4, short: "qui", name: "Quinta" },
  { value: 5, short: "sex", name: "Sexta" },
  { value: 6, short: "sáb", name: "Sábado" },
  { value: 0, short: "dom", name: "Domingo" },
];

export const ALL_DAYS = DAYS.map(({ value }) => value);

/** Os sete dias em uma linha, que cabe em 360 px com 44 px por dia. */
export function WeekdayPicker({
  legend = "Dias",
  single = false,
  value,
  onToggle,
  error,
}: {
  legend?: string;
  /** Um dia só, como o do horário fixo. */
  single?: boolean;
  value: readonly Weekday[];
  onToggle: (weekday: Weekday) => void;
  error?: string;
}) {
  return (
    <div>
      <OptionGroup legend={legend} className="-mx-1 [&>div]:gap-1 [&>div]:flex-nowrap [&>legend]:mx-1">
        {DAYS.map((day) => (
          <Option
            key={day.value}
            multiple={!single}
            {...(single && { name: legend })}
            aria-label={day.name}
            aria-invalid={!!error}
            checked={value.includes(day.value)}
            onChange={() => onToggle(day.value)}
            className="min-w-0 flex-1 px-0"
          >
            {day.short}
          </Option>
        ))}
      </OptionGroup>
      {error && <FieldError className="mt-2">{error}</FieldError>}
    </div>
  );
}
