import { formatTime } from "@racha/core";
import { useId } from "react";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";

export const DAY = 24 * 60;
const STEP = 30;

export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

const timeAt = (minutes: number) =>
  [Math.floor(minutes / 60) % 24, minutes % 60].map((part) => String(part).padStart(2, "0")).join(":");

/** Horas de 30 em 30 minutos, a partir de `after`, sem repetir. */
const timesFrom = (first: number, last: number) =>
  Array.from({ length: Math.max(0, (last - first) / STEP + 1) }, (_, i) => first + i * STEP);

/**
 * Hora em lista, e não em relógio: a agenda só aceita hora cheia e meia hora. Com `after`, a
 * lista começa depois dela e segue pela madrugada, então "das 18h à 1h" é só escolher 1h.
 */
export function TimeSelect({
  label,
  value,
  onChange,
  after,
  until = after === undefined ? DAY - STEP : after === "00:00" ? DAY : minutesOf(after) + DAY - STEP,
  from = after === undefined ? 0 : minutesOf(after) + STEP,
  empty,
  error,
}: {
  label: string;
  value: string;
  onChange: (time: string) => void;
  after?: string;
  /** Limites da lista, em minutos desde a meia-noite; passam de 24h na madrugada. */
  from?: number;
  until?: number;
  /** Texto da opção sem hora: "Escolha", "Quando fecha". */
  empty?: string;
  error?: string;
}) {
  const id = useId();
  const times = timesFrom(from, until);
  const option = (minutes: number) => (
    <option key={minutes} value={timeAt(minutes)}>
      {minutes === DAY ? "Meia-noite" : formatTime(timeAt(minutes))}
    </option>
  );
  const late = times.filter((minutes) => minutes > DAY);

  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={!!error}
        aria-describedby={error && `${id}-error`}
      >
        {empty && <option value="">{empty}</option>}
        {times.filter((minutes) => minutes <= DAY).map(option)}
        {late.length > 0 && <optgroup label="Depois da meia-noite">{late.map(option)}</optgroup>}
      </NativeSelect>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </Field>
  );
}
