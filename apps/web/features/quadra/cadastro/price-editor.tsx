import type { Weekday } from "@racha/core";
import { formatCents, formatTime, formatWeekdays } from "@racha/core";
import type { DayPrices } from "@racha/core";
import { Plus, X } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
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

/** O mesmo nome do botão que criou, enquanto for verdade. */
function titleOf(exception: ExceptionValues): string {
  const { weekdays } = exception;
  if (isNight(exception)) return "À noite";
  const isWeekend = weekdays.length > 0 && weekdays.every((day) => WEEKEND.includes(day));
  return isWholeDay(exception) && isWeekend ? "Fim de semana" : "Outro valor";
}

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

  const hasWeekend = exceptions.some((item) => isWholeDay(item));
  const hasNight = exceptions.some(isNight);
  /** Dias que já têm um valor para o dia inteiro não entram na noite: valeria o errado. */
  const nightDays = openDays.filter(
    (day) => !exceptions.some((item) => isWholeDay(item) && item.weekdays.includes(day)),
  );
  const canSplitNight = openSpan.from < 18 * 60 && openSpan.until > 18 * 60;
  const weekend = WEEKEND.filter((day) => openDays.includes(day));

  return (
    <div className="grid gap-6">
      <MoneyField
        label={label}
        value={value.price}
        onChange={(price) => onChange({ ...value, price })}
        error={errors?.price}
        large
      />

      {exceptions.map((item, index) => (
        <div key={index} className="grid gap-4">
          <Separator />
          <div className="-my-1 flex items-center justify-between">
            <h3 className="font-semibold">{titleOf(item)}</h3>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="Tirar este valor"
              onClick={() =>
                onChange({ ...value, exceptions: exceptions.filter((_, i) => i !== index) })
              }
            >
              <X />
            </Button>
          </div>
          <MoneyField
            label="Valor por hora"
            value={item.price}
            onChange={(price) => update(index, { price })}
            error={errors?.exceptions[index]?.price}
            autoFocus={item.price === ""}
          />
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
          <div className="grid grid-cols-2 gap-3">
            <TimeSelect
              label="Começa"
              value={item.start}
              from={openSpan.from}
              until={openSpan.until - 30}
              empty="Quando abre"
              onChange={(start) => update(index, { start, ...(start === item.end && { end: "" }) })}
            />
            <TimeSelect
              label="Termina"
              value={item.end}
              from={(item.start ? minutesAfterOpening(item.start, openSpan.from) : openSpan.from) + 30}
              until={openSpan.until}
              empty="Quando fecha"
              onChange={(end) => update(index, { end })}
            />
          </div>
        </div>
      ))}

      {exceptions.length < MAX_EXCEPTIONS && (
        <fieldset className="border-t pt-5">
          <legend className="sr-only">Cobrar outro valor</legend>
          <p className="mb-3 font-medium">
            {exceptions.length > 0 ? "Mais algum valor diferente?" : "Cobra diferente em algum horário?"}
          </p>
          <div className="flex flex-wrap gap-2">
            {canSplitNight && !hasNight && (
              <AddButton onClick={() => add({ weekdays: [...nightDays], start: "18:00", end: "" })}>
                À noite
              </AddButton>
            )}
            {weekend.length > 0 && openDays.length > weekend.length && !hasWeekend && (
              <AddButton onClick={() => add({ weekdays: weekend, start: "", end: "" })}>
                Fim de semana
              </AddButton>
            )}
            <AddButton onClick={() => add({ weekdays: [], start: "", end: "" })}>
              Outro horário
            </AddButton>
          </div>
        </fieldset>
      )}

      {exceptions.length > 0 && result.some(({ parts }) => parts.some((part) => part.centsPerHour)) && (
        <WeekPrices result={result} />
      )}
    </div>
  );
}

function AddButton({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <Button type="button" variant="outline" onClick={onClick}>
      <Plus /> {children}
    </Button>
  );
}

/** A hora em minutos, contada como madrugada se for antes de abrir. */
const minutesAfterOpening = (time: string, open: number) =>
  minutesOf(time) + (minutesOf(time) < open ? DAY : 0);

/** O resultado em palavras, para conferir sem fazer conta. */
function WeekPrices({ result }: { result: DayPrices[] }) {
  return (
    <section className="rounded-lg bg-muted p-3">
      <h3 className="font-semibold">Como fica</h3>
      <dl className="mt-2 grid gap-2.5">
        {result.map(({ weekdays, parts }) => (
          <div key={weekdays.join()}>
            <dt className="text-sm text-muted-foreground first-letter:uppercase">
              {formatWeekdays(weekdays)}
            </dt>
            {parts.map(({ start, end, centsPerHour }) => (
              <dd key={start} className="flex justify-between gap-3 tabular-nums">
                <span>
                  {formatTime(start)} às {formatTime(end)}
                </span>
                <span className={centsPerHour === null ? "text-destructive" : "font-medium"}>
                  {centsPerHour === null ? "Falta o valor" : formatCents(centsPerHour, { short: true })}
                </span>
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
  large = false,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  help?: string;
  large?: boolean;
  autoFocus?: boolean;
}) {
  const id = useId();
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="relative">
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground ${large ? "text-xl" : ""}`}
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
          className={large ? "h-14 pl-12 text-2xl font-semibold tabular-nums" : "pl-10 tabular-nums"}
        />
      </div>
      {help && !error && <FieldDescription id={`${id}-help`}>{help}</FieldDescription>}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </Field>
  );
}
