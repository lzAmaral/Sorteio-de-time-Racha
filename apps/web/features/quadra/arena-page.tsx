import type { Availability, PublicArena } from "@racha/contracts";
import {
  addDays,
  dayRows,
  formatCents,
  formatClosing,
  formatDate,
  formatTime,
  formatTimeRange,
  longestFrom,
  utcToLocal,
} from "@racha/core";
import type { Interval } from "@racha/core";
import { useEffect, useRef } from "react";
import { CourtHeader } from "@/components/ui/court-header";
import { Segmented } from "@/components/ui/segmented";
import { SlotRow } from "@/components/ui/slot-row";
import { Stepper } from "@/components/ui/stepper";
import { TabStrip } from "@/components/ui/tab-strip";

/*
 * A página da quadra como o cliente vê. Só desenha: recebe tudo por propriedade, sem buscar
 * nada nem guardar estado. A prévia do painel calcula os horários no navegador; a página
 * pública (T06) usa os da API. Vai para a página pública: do contrato, só `import type`.
 */

export type Start = Availability["courts"][number]["starts"][number];
export type Duration = Availability["durationMinutes"];

/** As durações que o contrato aceita na página pública. */
export const DURATIONS: readonly Duration[] = [60, 90, 120, 150, 180];

const MINUTE_MS = 60_000;

export interface BookingChoice {
  /** Dia de funcionamento, "AAAA-MM-DD". */
  date: string;
  courtId: string;
  durationMinutes: Duration;
  /** Nulo enquanto a pessoa não escolheu. */
  startsAt: number | null;
}

/** Um dia de uma quadra: quando abre e o que dá para reservar. */
export interface OpenDay {
  open: readonly Interval[];
  /** Inícios livres para uma hora: deles sai a lista, e até onde cada horário pode crescer. */
  starts: readonly Start[];
  bookableFrom: number;
}

/**
 * A duração que cabe no horário escolhido: a pedida ou, se outra reserva vem antes, a maior
 * possível. Nulo se o horário não está livre.
 */
export function fittingDuration(
  { startsAt, durationMinutes }: Pick<BookingChoice, "startsAt" | "durationMinutes">,
  day: OpenDay | null,
): Duration | null {
  if (startsAt === null || !day) return null;
  const longest = longestFrom(startsAt, instantsOf(day));
  return DURATIONS.filter((minutes) => minutes <= Math.min(longest, durationMinutes)).at(-1) ?? null;
}

const instantsOf = ({ starts }: OpenDay) => starts.map(({ startsAt }) => startsAt);

/** Quantos horários de uma hora o dia tem, como a lista mostra. */
export const countFree = (day: OpenDay): number =>
  dayRows({ ...day, starts: instantsOf(day) }).filter(({ kind }) => kind === "livre").length;

export function ArenaPage({
  arena,
  today,
  days,
  choice,
  onChange,
  day,
  empty = <NoSlots title="Nenhum horário livre neste dia" />,
  notice,
  saved,
  titleAs,
}: {
  arena: Pick<PublicArena, "name" | "city" | "address" | "cancellationPolicy" | "courts">;
  /** Data de hoje no relógio da quadra. */
  today: string;
  days: readonly string[];
  choice: BookingChoice;
  onChange: (change: Partial<BookingChoice>) => void;
  /** O dia e a quadra escolhidos. Nulo enquanto carrega. */
  day: OpenDay | null;
  /** O que aparece no lugar da lista quando não há horário livre. */
  empty?: React.ReactNode;
  /** Aviso sobre os horários, logo acima deles. */
  notice?: React.ReactNode;
  /** As reservas de quem está vendo, entre o topo e os dias. */
  saved?: React.ReactNode;
  titleAs?: React.ComponentProps<typeof CourtHeader>["as"];
}) {
  return (
    <>
      <ArenaHeader arena={arena} as={titleAs}>
        {arena.courts.length > 1 && (
          <Segmented
            legend="Quadra"
            className="mt-4"
            options={arena.courts.map(({ id, name }) => ({ value: id, label: name }))}
            value={choice.courtId}
            onChange={(courtId) => onChange({ courtId })}
          />
        )}
      </ArenaHeader>
      {saved}
      <TabStrip
        legend="Dia"
        options={days.map((date) => ({ value: date, label: dayName(date, today) }))}
        value={choice.date}
        onChange={(date) => onChange({ date })}
      />
      <section aria-label="Horários" aria-busy={day === null} className="grid gap-3 py-4">
        {notice}
        {!day ? (
          <LoadingSlots />
        ) : day.starts.length === 0 ? (
          empty
        ) : (
          <Slots day={day} choice={choice} onChange={onChange} />
        )}
      </section>
      <section className="-mx-4 border-t px-4 py-6">
        <h2 className="type-title">Regras da quadra</h2>
        <p className="mt-2">A reserva só vale depois que a quadra confirmar.</p>
        {arena.cancellationPolicy && (
          <p className="mt-2 break-words whitespace-pre-line">{arena.cancellationPolicy}</p>
        )}
      </section>
    </>
  );
}

/** Nome e endereço da quadra, no topo azul. */
export function ArenaHeader({
  arena,
  as,
  children,
}: {
  arena: Pick<PublicArena, "name" | "city" | "address">;
  as?: React.ComponentProps<typeof CourtHeader>["as"];
  children?: React.ReactNode;
}) {
  return (
    <CourtHeader title={arena.name} as={as}>
      <p className="mt-1 break-words">{[arena.address, arena.city].filter(Boolean).join(", ")}</p>
      {children}
    </CourtHeader>
  );
}

function Slots({
  day,
  choice,
  onChange,
}: {
  day: OpenDay;
  choice: BookingChoice;
  onChange: (change: Partial<BookingChoice>) => void;
}) {
  const starts = instantsOf(day);
  const minutes = fittingDuration(choice, day);
  const chosen =
    minutes === null
      ? undefined
      : { startsAt: choice.startsAt!, endsAt: choice.startsAt! + minutes * MINUTE_MS };
  const rows = dayRows({ ...day, starts, chosen });
  const closesAt = utcToLocal(day.open.at(-1)!.endsAt).time;
  const first = rows[0]!;
  return (
    <>
      <p className="text-muted-foreground">
        {first.startsAt > day.open[0]!.startsAt &&
          `Hoje, de ${clock(first.startsAt)} em diante. `}
        Toque num horário livre.
      </p>
      <ul className="grid gap-1">
        {rows.map((row) => (
          <li key={row.startsAt}>
            {row.kind === "escolhido" ? (
              <Chosen slot={row} longest={longestFrom(row.startsAt, starts)} onChange={onChange} />
            ) : row.kind === "ocupado" ? (
              <SlotRow
                variant="busy"
                time={
                  row.endsAt - row.startsAt > 60 * MINUTE_MS
                    ? formatTimeRange(row)
                    : clock(row.startsAt)
                }
                label="Ocupado"
              />
            ) : (
              <SlotRow
                variant="free"
                time={clock(row.startsAt)}
                label="Livre"
                aside={`${priceAt(day, row.startsAt)} por hora`}
                onClick={() => onChange({ startsAt: row.startsAt })}
              />
            )}
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground">Aberta {formatClosing(closesAt)}.</p>
    </>
  );
}

/** O horário escolhido: a hora em letra grande, e quanto tempo de meia em meia hora. */
function Chosen({
  slot,
  longest,
  onChange,
}: {
  slot: Interval;
  /** Até quantos minutos dá para jogar a partir deste início. */
  longest: number;
  onChange: (change: Partial<BookingChoice>) => void;
}) {
  const block = useRef<HTMLDivElement>(null);
  const minutes = (slot.endsAt - slot.startsAt) / MINUTE_MS;
  const [less, more] = [-1, 1].map((step) => DURATIONS[DURATIONS.indexOf(minutes as Duration) + step]);
  const fitsMore = more !== undefined && more <= longest;
  const halfHourLater = slot.startsAt + 30 * MINUTE_MS;
  // A linha tocada deu lugar a este bloco: sem isto, quem usa teclado volta ao topo da página.
  useEffect(() => {
    if (document.activeElement === document.body) block.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div
      ref={block}
      tabIndex={-1}
      className="rounded-lg bg-selected p-4 text-selected-foreground outline-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3">
        <p className="type-display whitespace-nowrap">{formatTimeRange(slot)}</p>
        <Stepper
          value={durationName(minutes)}
          lessLabel="Meia hora a menos"
          moreLabel="Meia hora a mais"
          onLess={less === undefined ? undefined : () => onChange({ durationMinutes: less })}
          onMore={fitsMore ? () => onChange({ durationMinutes: more }) : undefined}
        />
      </div>
      {longest > minutes && (
        <button
          type="button"
          onClick={() => onChange({ startsAt: halfHourLater })}
          className="-mb-3 flex h-11 cursor-pointer items-center font-semibold underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-current"
        >
          Passar para {clock(halfHourLater)}
        </button>
      )}
    </div>
  );
}

function LoadingSlots() {
  return (
    <div role="status" className="grid gap-1">
      <p className="mb-2 text-muted-foreground">Buscando os horários…</p>
      {[100, 100, 80, 55, 30].map((opacity, i) => (
        <div key={i} className="h-14 rounded-lg bg-muted" style={{ opacity: `${opacity}%` }} />
      ))}
    </div>
  );
}

/** Dia sem horário livre. `children` mostra para onde ir. */
export function NoSlots({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="grid gap-3 pt-3">
      <h2 className="type-display">{title}</h2>
      {children}
    </div>
  );
}

/** Valor e lugar do horário escolhido, para a barra de baixo. */
export function BookingSummary({
  start,
  today,
  courtName,
}: {
  start: Start | undefined;
  today: string;
  courtName?: string;
}) {
  if (!start) return <p className="text-muted-foreground">Escolha um horário</p>;
  return (
    <>
      <p className="type-display whitespace-nowrap">{formatCents(start.priceCents)}</p>
      <p className="truncate text-muted-foreground">
        {[start.date === today ? "hoje" : formatDate(start.date), courtName]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </>
  );
}

const clock = (instant: number) => formatTime(utcToLocal(instant).time);

const priceAt = ({ starts }: OpenDay, startsAt: number) =>
  formatCents(starts.find((start) => start.startsAt === startsAt)!.priceCents, { short: true });

/** Ontem só aparece depois da meia-noite: é a noite que ainda está em curso. */
function dayName(date: string, today: string): string {
  if (date < today) return "madrugada de hoje";
  const [weekday, dayAndMonth] = formatDate(date).split(", ") as [string, string];
  const day = date.slice(0, 7) === today.slice(0, 7) ? Number(date.slice(8)) : dayAndMonth;
  if (date === today) return `hoje, ${day}`;
  return date === addDays(today, 1) ? `amanhã, ${day}` : `${weekday} ${day}`;
}

const durationName = (minutes: number) =>
  `${Math.floor(minutes / 60)}h${minutes % 60 ? minutes % 60 : ""}`;
