import type { Weekday } from "@racha/core";
import { formatCents, formatTime, formatWeekdays } from "@racha/core";
import type { DayPrices } from "@racha/core";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Option, OptionGroup } from "@/components/ui/option";
import { Separator } from "@/components/ui/separator";
import { RemoveButton } from "./remove-button";
import { DAY, minutesOf, TimeSelect } from "./time-select";
import { WeekdayPicker } from "./weekday-picker";

export interface ExceptionValues {
  weekdays: Weekday[];
  /** Vazio: quando abre. */
  start: string;
  /** Vazio: quando fecha. */
  end: string;
  price: string;
}

export interface PriceValues {
  price: string;
  exceptions: ExceptionValues[];
}

export interface PriceErrors {
  price?: string;
  exceptions: { price?: string; weekdays?: string }[];
}

const WEEKEND: Weekday[] = [6, 0];

/** Passar disso é tabela de outro tipo, e a API guarda até 42 faixas por quadra. */
const MAX_EXCEPTIONS = 4;

const isWholeDay = ({ start, end }: ExceptionValues) => start === "" && end === "";
const isNight = ({ start, end }: ExceptionValues) => start >= "17:00" && end === "";
const isWeekend = (exception: ExceptionValues) =>
  isWholeDay(exception) &&
  exception.weekdays.length > 0 &&
  exception.weekdays.every((day) => WEEKEND.includes(day));

/** O mesmo nome da opção que criou, enquanto for verdade. */
const titleOf = (exception: ExceptionValues) =>
  isNight(exception) ? "À noite" : isWeekend(exception) ? "Fim de semana" : "Outro valor";

/** Valor de sempre e, para quem precisa, outro valor à noite, no fim de semana ou quando for. */
export function PriceEditor({
  label = "Valor por hora",
  value,
  onChange,
  openDays,
  openSpan,
  result,
  errors,
}: {
  label?: string;
  value: PriceValues;
  onChange: (value: PriceValues) => void;
  openDays: readonly Weekday[];
  /** Da primeira hora aberta à última, em minutos; passa de 24h na madrugada. */
  openSpan: { from: number; until: number };
  /** Como a semana fica com esses valores. */
  result: DayPrices[];
  errors?: PriceErrors;
}) {
  const { exceptions } = value;

  const update = (index: number, change: Partial<ExceptionValues>) =>
    onChange({
      ...value,
      exceptions: exceptions.map((item, i) => (i === index ? { ...item, ...change } : item)),
    });

  const add = (exception: Omit<ExceptionValues, "price">) =>
    onChange({ ...value, exceptions: [...exceptions, { ...exception, price: "" }] });

  const drop = (isOut: (item: ExceptionValues) => boolean) =>
    onChange({ ...value, exceptions: exceptions.filter((item) => !isOut(item)) });

  /** Dia que já tem um valor para o dia inteiro não entra em outro atalho: valeria o errado. */
  const freeDays = openDays.filter(
    (day) => !exceptions.some((item) => isWholeDay(item) && item.weekdays.includes(day)),
  );
  const weekend = WEEKEND.filter((day) => freeDays.includes(day));
  /** Marcar cria o valor, com os dias e a hora de costume; desmarcar tira. */
  const shortcuts = [
    {
      name: "À noite",
      matches: isNight,
      isPossible: openSpan.from < 18 * 60 && openSpan.until > 18 * 60,
      exception: { weekdays: freeDays, start: "18:00", end: "" },
    },
    {
      name: "Fim de semana",
      matches: isWeekend,
      isPossible: weekend.length > 0 && openDays.length > weekend.length,
      exception: { weekdays: weekend, start: "", end: "" },
    },
  ];
  const isFull = exceptions.length >= MAX_EXCEPTIONS;

  return (
    <div className="grid gap-6">
      <MoneyField
        label={label}
        value={value.price}
        onChange={(price) => onChange({ ...value, price })}
        error={errors?.price}
      />

      <OptionGroup
        legend="Cobra diferente em algum horário?"
        className="[&>div]:grid [&>div]:grid-cols-2"
      >
        {shortcuts.map(({ name, matches, isPossible, exception }) => {
          const isOn = exceptions.some(matches);
          return (
            (isOn || (isPossible && !isFull)) && (
              <Option
                key={name}
                multiple
                className="px-2"
                checked={isOn}
                onChange={() => (isOn ? drop(matches) : add(exception))}
              >
                {name}
              </Option>
            )
          );
        })}
        {!isFull && (
          <Button
            type="button"
            variant="outline"
            className="px-2 font-normal"
            onClick={() => add({ weekdays: [], start: "", end: "" })}
          >
            Outro horário
          </Button>
        )}
      </OptionGroup>

      {exceptions.map((item, index) => (
        <div key={index} className="grid gap-4">
          <Separator />
          <div className="flex items-center justify-between gap-3">
            <h3 className="type-title">{titleOf(item)}</h3>
            <RemoveButton label="Tirar este valor" onClick={() => drop((other) => other === item)} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <TimeSelect
              label="A partir de"
              value={item.start}
              from={openSpan.from}
              until={openSpan.until - 30}
              empty="Quando abre"
              onChange={(start) => update(index, { start, ...(start === item.end && { end: "" }) })}
            />
            <MoneyField
              label="Valor por hora"
              value={item.price}
              onChange={(price) => update(index, { price })}
              error={errors?.exceptions[index]?.price}
              autoFocus={item.price === ""}
            />
          </div>
          <WeekdayPicker
            legend="Dias com este valor"
            value={item.weekdays}
            onToggle={(day) =>
              update(index, {
                weekdays: item.weekdays.includes(day)
                  ? item.weekdays.filter((other) => other !== day)
                  : [...item.weekdays, day],
              })
            }
            error={errors?.exceptions[index]?.weekdays}
          />
          <TimeSelect
            label="Até"
            value={item.end}
            from={(item.start ? minutesAfterOpening(item.start, openSpan.from) : openSpan.from) + 30}
            until={openSpan.until}
            empty="Quando fecha"
            onChange={(end) => update(index, { end })}
          />
        </div>
      ))}

      {exceptions.length > 0 && result.some(({ parts }) => parts.some((part) => part.centsPerHour)) && (
        <WeekPrices result={result} />
      )}
    </div>
  );
}

/** A hora em minutos, contada como madrugada se for antes de abrir. */
const minutesAfterOpening = (time: string, open: number) =>
  minutesOf(time) + (minutesOf(time) < open ? DAY : 0);

/** O resultado em palavras, para conferir sem fazer conta. */
function WeekPrices({ result }: { result: DayPrices[] }) {
  return (
    <section className="rounded-lg bg-muted p-4">
      <h3 className="font-semibold">Como fica</h3>
      <dl className="mt-1 grid gap-3">
        {result.map(({ weekdays, parts }) => (
          <div key={weekdays.join()} className="grid gap-1">
            <dt className={result.length > 1 ? "text-muted-foreground first-letter:uppercase" : "sr-only"}>
              {formatWeekdays(weekdays)}
            </dt>
            {parts.map(({ start, end, centsPerHour }) => (
              <dd key={start} className="flex justify-between gap-3">
                <span>
                  Das {formatTime(start)} às {formatTime(end)}
                </span>
                {centsPerHour === null ? (
                  <span className="font-semibold text-destructive">Falta o valor</span>
                ) : (
                  <span className="font-semibold">
                    {formatCents(centsPerHour, { short: true })} por hora
                  </span>
                )}
              </dd>
            ))}
          </div>
        ))}
      </dl>
    </section>
  );
}

/** 12050 → "120,50"; 12000 → "120". Para preencher o `MoneyField`. */
export const centsText = (value: number | null) =>
  value === null
    ? ""
    : `${Math.floor(value / 100)}${value % 100 ? `,${String(value % 100).padStart(2, "0")}` : ""}`;

/** Valor em reais, como texto. Quem usa converte com `parseCents`. */
export function MoneyField({
  label,
  value,
  onChange,
  error,
  help,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  help?: string;
  autoFocus?: boolean;
}) {
  const id = useId();
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="relative">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-4 flex items-center"
        >
          R$
        </span>
        <Input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          maxLength={12}
          autoFocus={autoFocus}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : help && `${id}-help`}
          className="pl-10"
        />
      </div>
      {help && !error && <FieldDescription id={`${id}-help`}>{help}</FieldDescription>}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </Field>
  );
}
