import { zodResolver } from "@hookform/resolvers/zod";
import {
  cents,
  manualBookingInput,
  MAX_RECURRING_DAYS,
  phone,
  recurringBookingInput,
} from "@racha/contracts";
import type { Arena, Booking, RecurringBookingInput, RecurringBookingResult } from "@racha/contracts";
import {
  addDays,
  dayStarts,
  formatCents,
  formatDate,
  formatTime,
  formatTimeRange,
  formatWeekly,
  longestDuration,
  occupiesCourt,
  parseCents,
  weekdayOf,
} from "@racha/core";
import type { DayStart, Weekday } from "@racha/core";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import * as z from "zod";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Option, OptionGroup } from "@/components/ui/option";
import { GoogleButton } from "@/features/conta/sign-in";
import { centsText, MoneyField } from "@/features/quadra/cadastro/price-editor";
import { WeekdayPicker } from "@/features/quadra/cadastro/weekday-picker";
import { formatPhone } from "@/features/quadra/format";
import { api, isApiError, messageOf } from "@/lib/api";
import { refreshAgenda, showBooking, useAgenda, windowOf } from "./data";
import { keepForm } from "./form-draft";
import { capitalized, courtName, longDay, openingHoursOf, statusNow, tablePriceCents } from "./model";
import { useReleases } from "./releases";
import { SheetBody, SheetFooter, SheetHeader } from "./sheet";

const MINUTE_MS = 60_000;

/** O que já se sabe ao abrir: o buraco tocado, o pedido que venceu, o que ficou digitado. */
export interface FormStart {
  courtId: string;
  /** Dia de funcionamento. */
  date: string;
  startsAt: number | null;
  durationMinutes?: number;
  customerName?: string;
  customerPhone?: string;
  /** Texto do valor. Ausente: o da tabela. */
  price?: string;
  note?: string;
  isWeekly?: boolean;
  until?: string;
}

export interface WeeklyResult {
  kind: "weekly";
  id: string;
  body: RecurringBookingInput;
  /** Datas que entraram e datas que já tinham reserva. */
  created: number;
  skipped: number;
}

export type FormResult = { kind: "single"; booking: Booking } | WeeklyResult;

interface Values {
  courtId: string;
  date: string;
  startsAt: number | null;
  durationMinutes: number;
  customerName: string;
  customerPhone: string;
  price: string;
  note: string;
  isWeekly: boolean;
  until: string;
}

const { customerName, note } = manualBookingInput.shape;

/** Campo vazio é "sem telefone", "sem observação". */
const emptyAsNull = z.string().transform((text) => text.trim() || null);

const schema = z.object({
  courtId: z.string(),
  date: z.string(),
  startsAt: z.number().nullable().refine((startsAt) => startsAt !== null),
  durationMinutes: z.number(),
  customerName,
  customerPhone: emptyAsNull.pipe(phone.nullable()),
  /** Vazio: o servidor calcula pela tabela. */
  price: z.string().transform((text, context) => {
    if (text.trim() === "") return undefined;
    const value = parseCents(text);
    if (value !== null && cents.safeParse(value).success) return value;
    context.addIssue({
      code: "custom",
      message: value === null ? "Escreva só o valor. Exemplo: 120" : "Confira o valor: ficou alto demais.",
    });
    return z.NEVER;
  }),
  note: emptyAsNull.pipe(note.unwrap()),
  isWeekly: z.boolean(),
  until: z.string(),
});

const MESSAGES: Record<string, string> = {
  startsAt: "Escolha a hora.",
  customerName: "Escreva o nome.",
  customerPhone: "Confira o DDD e o número.",
  note: "Use até 200 letras.",
};

const DURATIONS = [30, 60, 90, 120, 150, 180];

/** "1h", "1h30", "30 min". */
const durationName = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h${minutes % 60 || ""}`;

/** Um ano é o padrão: horário fixo não costuma ter fim, e excluir é fácil. */
const PERIODS = [
  { label: "1 ano", days: 365 },
  { label: "6 meses", days: 182 },
  { label: "3 meses", days: 91 },
];

/** A próxima data, a partir de hoje, que cai no dia da semana. */
const nextDate = (weekday: Weekday, today: string) =>
  addDays(today, (weekday - weekdayOf(today) + 7) % 7);

/**
 * Lança uma reserva ou um horário fixo. É a mesma peça na agenda e no cadastro, onde
 * `onlyWeekly` troca o dia pelo dia da semana. Só o nome é obrigatório.
 */
export function BookingForm({
  accountId,
  arena,
  today,
  now,
  start,
  onlyWeekly = false,
  onSaved,
}: {
  accountId: string;
  arena: Arena;
  today: string;
  now: number;
  start: FormStart;
  onlyWeekly?: boolean;
  onSaved: (result: FormResult) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  // Uma por intenção: repetir depois de uma queda de internet não cria duas.
  const requestId = useRef(crypto.randomUUID());
  const [failure, setFailure] = useState<unknown>();
  const [signInProblem, setSignInProblem] = useState<string>();
  /** Datas ocupadas do horário fixo, para a pessoa decidir. */
  const [conflict, setConflict] = useState<{ body: RecurringBookingInput; occurrences: Occurrences }>();
  // Quem tocou em um buraco já escolheu quando e onde; quem usou o botão ainda não.
  const [isPlaceOpen, setPlaceOpen] = useState(onlyWeekly || start.startsAt === null);
  const [hasNote, setHasNote] = useState(!!start.note);

  const form = useForm<Values, unknown, z.output<typeof schema>>({
    defaultValues: {
      courtId: start.courtId,
      date: start.date,
      startsAt: start.startsAt,
      durationMinutes: start.durationMinutes ?? 60,
      customerName: start.customerName ?? "",
      customerPhone: start.customerPhone ?? "",
      price: start.price ?? "",
      note: start.note ?? "",
      isWeekly: onlyWeekly || (start.isWeekly ?? false),
      until: start.until ?? "",
    },
    // O foco no erro é daqui: há campo que o React Hook Form não conhece.
    shouldFocusError: false,
    resolver: zodResolver(schema, { error: ({ path = [] }) => MESSAGES[path.join(".")] }),
  });
  const { control, register, setValue, setError, formState } = form;
  const { errors, isSubmitting } = formState;
  const values = useWatch({ control }) as Values;
  const { courtId, date, startsAt, durationMinutes, isWeekly } = values;

  const court = arena.courts.find(({ id }) => id === courtId) ?? arena.courts[0]!;
  const starts = useMemo(
    () => dayStarts({ openingHours: openingHoursOf(arena, court.id), date }),
    [arena, court.id, date],
  );
  const chosen = [...starts.open, ...starts.closed].find((item) => item.startsAt === startsAt);

  // O que já ocupa a quadra nesse dia. Sem internet, fica vazio, e quem decide é a API.
  const { agenda } = useAgenda(arena.id, windowOf(date, today));
  const releases = useReleases();
  const busy = useMemo(
    () =>
      (agenda?.bookings ?? []).filter(
        (booking) =>
          booking.courtId === court.id && occupiesCourt(statusNow(booking, now, releases).status),
      ),
    [agenda, court.id, now, releases],
  );
  // No horário fixo, a data ocupada aparece depois, com todas as outras.
  const longest = startsAt === null || isWeekly ? Infinity : longestDuration(startsAt, busy);

  const tablePrice = startsAt === null ? null : tablePriceCents(court, startsAt, durationMinutes);
  const [ownPrice, setOwnPrice] = useState(start.price !== undefined);
  // O valor segue a tabela até a pessoa escrever o dela.
  useEffect(() => {
    if (!ownPrice) setValue("price", centsText(tablePrice));
  }, [ownPrice, tablePrice, setValue]);

  // Buraco de meia hora: a reserva nasce do tamanho que cabe.
  useEffect(() => {
    if (longest > 0 && durationMinutes > longest) setValue("durationMinutes", longest);
  }, [longest, durationMinutes, setValue]);

  const until = values.until || addDays(chosen?.date ?? date, PERIODS[0]!.days - 1);

  async function save(data: z.output<typeof schema>) {
    if (!chosen) return;
    setFailure(undefined);
    if (data.price === undefined && tablePrice === null) return askPrice();
    const details = {
      requestId: requestId.current,
      courtId: court.id,
      durationMinutes: data.durationMinutes,
      customerName: data.customerName,
      customerPhone: data.customerPhone,
      note: data.note,
      priceCents: data.price,
    };
    if (data.isWeekly) {
      await saveWeekly(weeklyBody(details, chosen));
      return;
    }
    try {
      const booking = await api("POST /api/arenas/:id/bookings", {
        params: { id: arena.id },
        body: { ...details, startsAt: chosen.startsAt },
      });
      showBooking(booking);
      onSaved({ kind: "single", booking });
    } catch (error) {
      handle(error);
    }
  }

  function weeklyBody(
    details: Omit<RecurringBookingInput, "weekday" | "time" | "from" | "until">,
    { date, time, startsAt }: DayStart,
  ): RecurringBookingInput {
    // O contrato fala do dia do calendário: a 0h30 da noite de sexta vai como sábado.
    // Começa na primeira data que ainda não passou.
    const weeksPast = Math.max(0, Math.ceil((now - startsAt) / (7 * 24 * 60 * MINUTE_MS)));
    const from = addDays(date, weeksPast * 7);
    const last = addDays(from, MAX_RECURRING_DAYS - 1);
    return { ...details, weekday: weekdayOf(date), time, from, until: until < last ? until : last };
  }

  async function saveWeekly(body: RecurringBookingInput) {
    const checked = recurringBookingInput.safeParse(body);
    if (!checked.success) {
      setError("until", { message: "Escolha uma data depois da primeira." });
      showError();
      return;
    }
    try {
      const result = await api("POST /api/arenas/:id/recurring-bookings", {
        params: { id: arena.id },
        body,
      });
      if (!result.created) {
        setConflict({ body, occurrences: result.occurrences });
        return;
      }
      void refreshAgenda();
      const created = result.occurrences.filter(({ status }) => status === "livre").length;
      onSaved({ kind: "weekly", id: result.id, body, created, skipped: result.occurrences.length - created });
    } catch (error) {
      setConflict(undefined);
      handle(error);
    }
  }

  function askPrice() {
    setOwnPrice(true);
    setError("price", { message: "Esse horário não tem preço na tabela. Escreva o valor." });
    showError();
  }

  /** Leva até o primeiro erro, que pode estar atrás do botão. */
  function showError() {
    requestAnimationFrame(() => {
      const field = formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]");
      field?.scrollIntoView({ block: "center" });
      field?.focus({ preventScroll: true });
    });
  }

  function handle(error: unknown) {
    if (isApiError(error, "slot_unavailable")) return askPrice();
    if (isApiError(error, "slot_taken")) {
      void refreshAgenda();
      setPlaceOpen(true);
    }
    // O envio anterior deu certo, e a resposta se perdeu. Este é outro pedido.
    if (isApiError(error, "request_id_reused")) {
      requestId.current = crypto.randomUUID();
      void refreshAgenda();
    }
    // Entrar de novo recarrega a página.
    if (isApiError(error, "unauthenticated")) {
      const { price, ...typed } = form.getValues();
      keepForm(accountId, { ...typed, ...(ownPrice && { price }) });
    }
    setFailure(error);
  }

  const submit = form.handleSubmit(save, (found) => {
    if (found.startsAt) setPlaceOpen(true);
    showError();
  });
  const signedOut = isApiError(failure, "unauthenticated");

  if (conflict) {
    return (
      <Conflicts
        {...conflict}
        isSaving={isSubmitting}
        onBack={() => setConflict(undefined)}
        onAccept={form.handleSubmit(() => saveWeekly({ ...conflict.body, skipConflicts: true }))}
      />
    );
  }

  const weekday = weekdayOf(date);
  return (
    <form ref={formRef} noValidate onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <SheetHeader>{onlyWeekly ? "Horário fixo" : "Nova reserva"}</SheetHeader>
      <SheetBody>
        <FieldGroup>
          {isPlaceOpen ? (
            <Place
              arena={arena}
              today={today}
              onlyWeekly={onlyWeekly}
              values={values}
              starts={starts}
              busy={isWeekly ? [] : busy}
              error={errors.startsAt?.message}
              onChange={(change) => {
                setFailure(undefined);
                for (const [key, value] of Object.entries(change)) {
                  setValue(key as keyof Values, value, { shouldValidate: formState.isSubmitted });
                }
              }}
            />
          ) : (
            chosen && (
              <div className="flex items-start justify-between gap-4 rounded-lg bg-muted p-4">
                <div className="min-w-0">
                  <p className="type-title">
                    {formatTimeRange({
                      startsAt: chosen.startsAt,
                      endsAt: chosen.startsAt + durationMinutes * MINUTE_MS,
                    })}
                  </p>
                  <p className="wrap-anywhere">
                    {longDay(date, today)}
                    {chosen.date !== date && ` (madrugada de ${formatDate(chosen.date)})`}
                    {"\u00a0"}· {court.name}
                  </p>
                </div>
                <Button type="button" variant="link" onClick={() => setPlaceOpen(true)}>
                  Mudar
                </Button>
              </div>
            )
          )}

          <OptionGroup legend="Duração" scroll>
            {[...new Set([...DURATIONS, durationMinutes])].sort((a, b) => a - b).map((minutes) => (
              <Option
                key={minutes}
                name="duracao"
                checked={minutes === durationMinutes}
                disabled={minutes > longest}
                onChange={() => setValue("durationMinutes", minutes)}
              >
                {durationName(minutes)}
              </Option>
            ))}
          </OptionGroup>

          <Field data-invalid={!!errors.customerName}>
            <FieldLabel htmlFor="customerName">Nome</FieldLabel>
            <Input
              id="customerName"
              autoFocus={!onlyWeekly && start.startsAt !== null && !start.customerName}
              placeholder={onlyWeekly || isWeekly ? "Quem joga nesse horário" : "Quem está reservando"}
              autoComplete="off"
              autoCapitalize="words"
              enterKeyHint="done"
              maxLength={60}
              aria-invalid={!!errors.customerName}
              aria-describedby="customerName-error"
              {...register("customerName")}
            />
            <FieldError id="customerName-error">{errors.customerName?.message}</FieldError>
          </Field>

          {!onlyWeekly && (
            <OptionGroup legend="Repetir">
              {[false, true].map((weekly) => (
                <Option
                  key={String(weekly)}
                  name="repetir"
                  checked={isWeekly === weekly}
                  onChange={() => setValue("isWeekly", weekly)}
                  className="flex-1"
                >
                  {weekly ? capitalized(formatWeekly(weekday)) : "Só este dia"}
                </Option>
              ))}
            </OptionGroup>
          )}

          {isWeekly && (
            <Until
              from={chosen?.date ?? date}
              value={until}
              error={errors.until?.message}
              onChange={(value) => setValue("until", value, { shouldValidate: true })}
            />
          )}

          <MoneyField
            label={isWeekly ? "Valor de cada dia" : "Valor"}
            value={values.price}
            onChange={(price) => {
              setOwnPrice(true);
              setValue("price", price, { shouldValidate: formState.isSubmitted });
            }}
            error={errors.price?.message}
            help={
              tablePrice !== null && parseCents(values.price) !== tablePrice
                ? `Pela sua tabela: ${formatCents(tablePrice, { short: true })}`
                : undefined
            }
          />

          <Field data-invalid={!!errors.customerPhone}>
            <FieldLabel htmlFor="customerPhone">
              Celular <span className="font-normal text-muted-foreground">(opcional)</span>
            </FieldLabel>
            <Input
              id="customerPhone"
              type="tel"
              inputMode="tel"
              placeholder="(81) 99876-5432"
              autoComplete="off"
              enterKeyHint="done"
              maxLength={30}
              aria-invalid={!!errors.customerPhone}
              aria-describedby="customerPhone-error"
              {...register("customerPhone", {
                onBlur: ({ target }: React.FocusEvent<HTMLInputElement>) => {
                  const formatted = formatPhone(target.value);
                  if (formatted !== target.value) setValue("customerPhone", formatted);
                },
              })}
            />
            <FieldError id="customerPhone-error">{errors.customerPhone?.message}</FieldError>
          </Field>

          {hasNote ? (
            <Field data-invalid={!!errors.note}>
              <FieldLabel htmlFor="note">Observação</FieldLabel>
              <Input
                id="note"
                autoFocus={!start.note}
                placeholder="Só você vê"
                autoComplete="off"
                enterKeyHint="done"
                maxLength={200}
                aria-invalid={!!errors.note}
                {...register("note")}
              />
              <FieldError>{errors.note?.message}</FieldError>
            </Field>
          ) : (
            <Button type="button" variant="link" className="w-fit" onClick={() => setHasNote(true)}>
              Escrever uma observação
            </Button>
          )}
        </FieldGroup>
      </SheetBody>
      <SheetFooter className="gap-3 border-t bg-muted">
        {failure !== undefined && (
          <Alert variant="destructive" {...problemOf(failure, signInProblem)} />
        )}
        {signedOut ? (
          <GoogleButton onError={setSignInProblem} />
        ) : (
          <div className="flex items-center justify-between gap-3">
            {startsAt === null ? (
              <p className="text-muted-foreground">Escolha a hora</p>
            ) : (
              <PriceSummary text={values.price} tablePrice={tablePrice} isWeekly={isWeekly} />
            )}
            <Button type="submit" size="lg" loading={isSubmitting}>
              {isSubmitting ? "Salvando…" : isWeekly ? "Criar horário fixo" : "Reservar"}
            </Button>
          </div>
        )}
      </SheetFooter>
    </form>
  );
}

/** O que dizer de um envio que falhou. */
function problemOf(failure: unknown, signInProblem?: string): { title: string; children: string } {
  if (isApiError(failure, "unauthenticated")) {
    return {
      title: "Você saiu da conta",
      children: signInProblem ?? "Entre de novo: o que você digitou fica guardado.",
    };
  }
  if (isApiError(failure, "request_id_reused")) {
    return {
      title: "O envio anterior tinha dado certo",
      children: "Confira na agenda. Para criar mais esta, toque de novo.",
    };
  }
  return { title: "Não deu para reservar", children: messageOf(failure) };
}

/** O valor que vai ser gravado, à vista mesmo com o campo fora da tela. */
function PriceSummary({
  text,
  tablePrice,
  isWeekly,
}: {
  text: string;
  tablePrice: number | null;
  isWeekly: boolean;
}) {
  const priceCents = text.trim() === "" ? tablePrice : parseCents(text);
  if (priceCents === null) return <p className="text-muted-foreground">Falta o valor</p>;
  return (
    <p className="min-w-0">
      <span className="type-display block whitespace-nowrap">{formatCents(priceCents)}</span>
      <span className="block text-muted-foreground">
        {isWeekly ? "cada dia" : priceCents === tablePrice ? "pela sua tabela" : "valor combinado"}
      </span>
    </p>
  );
}

/** Dia, hora e quadra. */
function Place({
  arena,
  today,
  onlyWeekly,
  values: { courtId, date, startsAt },
  starts,
  busy,
  error,
  onChange,
}: {
  arena: Arena;
  today: string;
  onlyWeekly: boolean;
  values: Values;
  starts: ReturnType<typeof dayStarts>;
  busy: readonly Booking[];
  error?: string;
  onChange: (change: Partial<Values>) => void;
}) {
  const id = useId();
  /** A mesma hora do relógio em outro dia ou outra quadra. */
  function move(change: { courtId?: string; date?: string }) {
    const [current] = [...starts.open, ...starts.closed].filter((item) => item.startsAt === startsAt);
    const next = dayStarts({
      openingHours: openingHoursOf(arena, change.courtId ?? courtId),
      date: change.date ?? date,
    });
    const same = [...next.open, ...next.closed].find(({ time }) => time === current?.time);
    onChange({ ...change, startsAt: same?.startsAt ?? null });
  }
  const option = ({ startsAt, time }: DayStart) => {
    const isTaken = longestDuration(startsAt, busy) === 0;
    return (
      <option key={startsAt} value={startsAt} disabled={isTaken}>
        {formatTime(time)}
        {isTaken && " (ocupado)"}
      </option>
    );
  };
  const late = starts.open.filter((item) => item.date !== date);

  return (
    <>
      {arena.courts.length > 1 && (
        <OptionGroup legend="Quadra" scroll>
          {arena.courts.map((court) => (
            <Option
              key={court.id}
              name="quadra"
              checked={court.id === courtId}
              onChange={() => move({ courtId: court.id })}
              className="max-w-60"
            >
              <span className="line-clamp-2 wrap-anywhere">{courtName(arena, court.id)}</span>
            </Option>
          ))}
        </OptionGroup>
      )}
      {onlyWeekly && (
        <WeekdayPicker
          single
          legend="Dia da semana"
          value={[weekdayOf(date)]}
          onToggle={(weekday) => move({ date: nextDate(weekday, today) })}
        />
      )}
      <div className={onlyWeekly ? undefined : "grid grid-cols-2 gap-3"}>
        {!onlyWeekly && (
          <Field>
            <FieldLabel htmlFor={`${id}-dia`}>Dia</FieldLabel>
            <Input
              id={`${id}-dia`}
              type="date"
              value={date}
              onChange={({ target }) => target.value && move({ date: target.value })}
              className="px-3"
            />
          </Field>
        )}
        <Field data-invalid={!!error}>
          <FieldLabel htmlFor={`${id}-hora`}>Começa</FieldLabel>
          <NativeSelect
            id={`${id}-hora`}
            value={startsAt ?? ""}
            onChange={({ target }) => onChange({ startsAt: Number(target.value) })}
            aria-invalid={!!error}
            aria-describedby={`${id}-erro`}
          >
            {startsAt === null && <option value="">Escolha</option>}
            {starts.open.filter((item) => item.date === date).map(option)}
            {late.length > 0 && <optgroup label="Depois da meia-noite">{late.map(option)}</optgroup>}
            {starts.closed.length > 0 && (
              <optgroup label="Com a quadra fechada">{starts.closed.map(option)}</optgroup>
            )}
          </NativeSelect>
          <FieldError id={`${id}-erro`}>{error}</FieldError>
        </Field>
      </div>
    </>
  );
}

/** Até quando o horário fixo vale. */
function Until({
  from,
  value,
  error,
  onChange,
}: {
  from: string;
  value: string;
  error?: string;
  onChange: (until: string) => void;
}) {
  const options = PERIODS.map(({ label, days }) => ({ label, date: addDays(from, days - 1) }));
  const [isCustom, setCustom] = useState(!options.some(({ date }) => date === value));
  return (
    <div>
      <OptionGroup legend="Até quando" scroll>
        {options.map(({ label, date }) => (
          <Option
            key={label}
            name="ate-quando"
            checked={!isCustom && date === value}
            onChange={() => {
              setCustom(false);
              onChange(date);
            }}
          >
            {label}
          </Option>
        ))}
        <Option name="ate-quando" checked={isCustom} onChange={() => setCustom(true)}>
          Outra data
        </Option>
      </OptionGroup>
      {isCustom && (
        <Input
          type="date"
          aria-label="Última data"
          aria-invalid={!!error}
          min={from}
          max={addDays(from, MAX_RECURRING_DAYS - 1)}
          value={value}
          onChange={({ target }) => target.value && onChange(target.value)}
          className="mt-2"
        />
      )}
      <FieldError className="mt-2">{error}</FieldError>
    </div>
  );
}

type Occurrences = RecurringBookingResult["occurrences"];

/** Quantas datas ocupadas cabem na folha sem virar uma parede de números. */
const VISIBLE_CONFLICTS = 8;

/** Mostra o que já está ocupado antes de criar. Nada foi gravado até aqui. */
function Conflicts({
  body,
  occurrences,
  isSaving,
  onBack,
  onAccept,
}: {
  body: RecurringBookingInput;
  occurrences: Occurrences;
  isSaving: boolean;
  onBack: () => void;
  onAccept: () => void;
}) {
  const free = occurrences.filter(({ status }) => status === "livre").length;
  const taken = occurrences.filter(({ status }) => status !== "livre");
  return (
    <>
      <SheetHeader>
        {free === 0
          ? "Esse horário já está ocupado"
          : taken.length === 1
            ? "1 data já está ocupada"
            : `${taken.length} datas já estão ocupadas`}
      </SheetHeader>
      <SheetBody>
        <p className="wrap-anywhere">
          {capitalized(formatWeekly(body.weekday))}, {formatTime(body.time)}, {body.customerName}
        </p>
        {free > 0 && (
          <ul className="mt-4 flex flex-wrap items-center gap-2">
            {taken.slice(0, VISIBLE_CONFLICTS).map(({ date }) => (
              <li key={date} className="rounded-sm bg-destructive-bg px-2 py-1 text-destructive">
                {formatDate(date)}
              </li>
            ))}
            {taken.length > VISIBLE_CONFLICTS && (
              <li className="text-destructive">e mais {taken.length - VISIBLE_CONFLICTS}</li>
            )}
          </ul>
        )}
        <p className="mt-4">
          {free === 0
            ? `As ${taken.length} datas desse período já têm reserva. Escolha outro horário ou outra quadra.`
            : `As outras ${free} estão livres. Quem já reservou continua com a reserva.`}
        </p>
      </SheetBody>
      <SheetFooter>
        {free > 0 && (
          <Button size="lg" loading={isSaving} onClick={onAccept}>
            {isSaving ? "Salvando…" : free === 1 ? "Criar na data livre" : `Criar nas ${free} datas livres`}
          </Button>
        )}
        <Button size="lg" variant="outline" disabled={isSaving} onClick={onBack}>
          Mudar o horário
        </Button>
      </SheetFooter>
    </>
  );
}

/** Fim do horário fixo: quantas datas entraram e quantas ficaram de fora. */
export function WeeklyCreated({
  result: { body, created, skipped },
  onClose,
}: {
  result: WeeklyResult;
  onClose: () => void;
}) {
  return (
    <>
      <SheetHeader>Horário fixo criado</SheetHeader>
      <SheetBody>
        <p className="font-semibold wrap-anywhere">
          {capitalized(formatWeekly(body.weekday))}, {formatTime(body.time)}, {body.customerName}
        </p>
        <p role="status" className="mt-1">
          {created === 1 ? "1 data entrou" : `${created} datas entraram`} na agenda.
          {skipped > 0 && ` ${skipped === 1 ? "1 ficou" : `${skipped} ficaram`} de fora, porque já tinha reserva.`}
        </p>
      </SheetBody>
      <SheetFooter>
        <Button size="lg" variant="outline" onClick={onClose}>
          Fechar
        </Button>
      </SheetFooter>
    </>
  );
}
