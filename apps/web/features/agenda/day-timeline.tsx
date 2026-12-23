import type { Booking } from "@racha/contracts";
import { firstName, formatCents, formatTime, formatTimeRange, utcToLocal } from "@racha/core";
import type { Interval } from "@racha/core";
import { cn } from "cn";
import { Clock, Plus } from "lucide-react";
import type { Column } from "./model";
import { bandsOf, heightOf, hoursOf, HOUR_PX, topOf } from "./scale";
import type { Band } from "./scale";

/** Largura da coluna de horas, em classes: cabe "19h" e, na linha de agora, "19h30". */
const AXIS = "w-9";

export interface FreeSlot extends Interval {
  courtId: string;
}

/**
 * O dia em blocos, uma coluna por quadra. Cinco cabem em 360 px porque a hora fica só no eixo
 * e o bloco estreito mostra só o primeiro nome. Tocar no nome da quadra abre ela sozinha, com
 * tudo escrito.
 */
export function DayTimeline({
  columns,
  from,
  now,
  highlightId,
  focusedId,
  onFocus,
  onOpen,
  onPick,
}: {
  columns: readonly Column[];
  /** O que acabou antes daqui fica recolhido. */
  from?: number;
  now: number;
  /** Reserva que acabou de entrar. */
  highlightId?: string;
  focusedId: string | null;
  onFocus: (courtId: string | null) => void;
  onOpen: (booking: Booking) => void;
  onPick: (slot: FreeSlot) => void;
}) {
  const shown = focusedId ? columns.filter(({ court }) => court.id === focusedId) : columns;
  const intervals = shown.flatMap(({ open, bookings }) => [...open, ...bookings]);
  const bands = bandsOf(intervals, from);
  const height = heightOf(bands);
  const isNowShown = bands.some(({ startsAt, endsAt }) => startsAt <= now && now < endsAt);

  return (
    <div>
      {columns.length > 1 && (
        <CourtNames columns={shown} isFocused={focusedId !== null} onFocus={onFocus} />
      )}
      <div className="flex pt-2 pb-1">
        <div className={cn("relative shrink-0", AXIS)} style={{ height }} aria-hidden="true">
          {hoursOf(bands).map((at) => (
            <span
              key={at}
              className="absolute left-0 -translate-y-1/2 text-sm leading-none text-muted-foreground tabular-nums"
              style={{ top: topOf(bands, at) }}
            >
              {/* A hora de agora fica no lugar da hora cheia que ela cobriria. */}
              {isNowShown && Math.abs(topOf(bands, at) - topOf(bands, now)) < 18
                ? ""
                : formatTime(utcToLocal(at).time)}
            </span>
          ))}
        </div>
        <div className="relative flex min-w-0 flex-1 gap-1">
          {hoursOf(bands).map((at) => (
            <div
              key={at}
              aria-hidden="true"
              className="absolute inset-x-0 border-t"
              style={{ top: topOf(bands, at) }}
            />
          ))}
          {shown.map((column) => (
            <CourtColumn
              key={column.court.id}
              column={column}
              bands={bands}
              density={shown.length === 1 ? "full" : shown.length <= 3 ? "medium" : "narrow"}
              now={now}
              highlightId={highlightId}
              onOpen={onOpen}
              onPick={onPick}
            />
          ))}
          {bands
            .filter(({ isGap }) => isGap)
            .map(({ startsAt, endsAt, top, height }) => (
              <p
                key={startsAt}
                className="absolute inset-x-0 flex items-center justify-center bg-muted text-sm text-muted-foreground"
                style={{ top, height }}
              >
                Fechado, {formatTimeRange({ startsAt, endsAt })}
              </p>
            ))}
          {isNowShown && <NowLine top={topOf(bands, now)} now={now} />}
        </div>
      </div>
    </div>
  );
}

function CourtNames({
  columns,
  isFocused,
  onFocus,
}: {
  columns: readonly Column[];
  isFocused: boolean;
  onFocus: (courtId: string | null) => void;
}) {
  const [first] = columns;
  return (
    <div className="sticky top-0 z-10 -mx-4 flex border-b bg-background px-4">
      <div className={cn("shrink-0", AXIS)} />
      {isFocused && first ? (
        <div className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3">
          <p className="min-w-0 truncate font-semibold">{first.court.name}</p>
          <button
            type="button"
            onClick={() => onFocus(null)}
            className="relative shrink-0 font-medium text-link underline underline-offset-4 outline-none after:absolute after:-inset-x-2 after:-inset-y-3 focus-visible:ring-2 focus-visible:ring-ring"
          >
            Ver todas
          </button>
        </div>
      ) : (
        <div className="flex min-w-0 flex-1 gap-1">
          {columns.map(({ court }) => (
            <button
              key={court.id}
              type="button"
              aria-label={`Ver só ${court.name}`}
              onClick={() => onFocus(court.id)}
              className={cn(
                "flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-md text-center leading-4 font-semibold outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                columns.length > 3 ? "text-[13px] tracking-tight" : "px-0.5 text-sm",
              )}
            >
              <span className="line-clamp-2 min-w-0 wrap-anywhere">{court.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type Density = "full" | "medium" | "narrow";

function CourtColumn({
  column: { court, open, free, bookings },
  bands,
  density,
  now,
  highlightId,
  onOpen,
  onPick,
}: {
  column: Column;
  bands: readonly Band[];
  density: Density;
  now: number;
  highlightId?: string;
  onOpen: (booking: Booking) => void;
  onPick: (slot: FreeSlot) => void;
}) {
  const place = ({ startsAt, endsAt }: Interval) => {
    const top = topOf(bands, startsAt);
    return { top, height: topOf(bands, endsAt) - top };
  };
  /** Deixa a linha da hora à vista em cima do buraco. */
  const below = ({ top, height }: { top: number; height: number }) => ({ top: top + 1, height: height - 1 });
  return (
    // O fundo cinza é a quadra fechada; o que abre é branco por cima.
    <div className="relative min-w-0 flex-1 bg-muted">
      {open.map((range) => (
        <div key={range.startsAt} className="absolute inset-x-0 bg-background" style={place(range)} />
      ))}
      {hoursOf(bands).map((at) => (
        <div
          key={at}
          aria-hidden="true"
          className="absolute inset-x-0 border-t"
          style={{ top: topOf(bands, at) }}
        />
      ))}
      {free
        .filter(({ endsAt }) => endsAt > now)
        .map((slot) => (
          <button
            key={slot.startsAt}
            type="button"
            data-free={slot.startsAt}
            aria-label={`Reservar ${court.name}, ${formatTimeRange(slot)}`}
            onClick={() => onPick({ ...slot, courtId: court.id })}
            className={cn(
              "absolute inset-x-0 flex scroll-mt-14 items-center justify-center rounded-md bg-background text-placeholder transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-border",
              isShort(place(slot).height) && SHORT_TARGET,
            )}
            style={below(place(slot))}
          >
            <span
              aria-hidden="true"
              className={cn("flex items-center gap-1.5 px-1", ABOVE_NOW)}
            >
              <Plus className="size-4 shrink-0" />
              {density === "full" && "Livre"}
            </span>
          </button>
        ))}
      {bookings.map((booking) => {
        const { top, height } = place(booking);
        if (height <= 0) return null;
        return (
          <Block
            key={booking.id}
            booking={booking}
            density={density}
            style={{ top: top + 1, height: height - 2 }}
            isShort={isShort(height)}
            isNew={booking.id === highlightId}
            onOpen={() => onOpen(booking)}
          />
        );
      })}
    </div>
  );
}

const BLOCK_COLOR: Partial<Record<Booking["status"], string>> = {
  solicitada: "bg-pending-bg text-pending hover:brightness-95",
  confirmada: "bg-success-bg text-success hover:brightness-95",
  concluida: "bg-border text-foreground hover:brightness-95",
};

/** Meia hora tem 26 px. */
const isShort = (height: number) => height < HOUR_PX * 0.75;

/** Estende o toque da meia hora para 44 px, por cima da beirada dos vizinhos. */
const SHORT_TARGET = "z-1 after:absolute after:inset-x-0 after:-inset-y-2.5";

/** A linha de agora passa por trás do que está escrito, e não por cima. */
const ABOVE_NOW = "relative z-6 bg-inherit";

/** Uma palavra, para a cor não falar sozinha. O bloco estreito tem espaço só para ela. */
export function wordOf({ status, origin, paidAt }: Booking): string {
  if (status === "solicitada") return "Pedido";
  if (paidAt !== null) return "Pago";
  return origin === "fixo" ? "Fixo" : "A pagar";
}

function Block({
  booking,
  density,
  style,
  isShort,
  isNew,
  onOpen,
}: {
  booking: Booking;
  density: Density;
  style: React.CSSProperties;
  isShort: boolean;
  isNew: boolean;
  onOpen: () => void;
}) {
  const { customerName, status, priceCents } = booking;
  const word = wordOf(booking);
  return (
    <button
      type="button"
      data-booking={booking.id}
      aria-label={`${customerName}, ${formatTimeRange(booking)}, ${word}`}
      onClick={onOpen}
      style={style}
      className={cn(
        "absolute inset-x-0 flex rounded-md text-left transition outline-none focus-visible:ring-2 focus-visible:ring-ring",
        density === "narrow" ? "px-1 text-[13px] leading-4" : "px-2 leading-5",
        isShort ? cn("items-center gap-2", SHORT_TARGET) : "flex-col items-start overflow-hidden py-1.5",
        isNew && "ring-2 ring-selected",
        BLOCK_COLOR[status],
      )}
    >
      <span
        className={cn(
          "min-w-0 font-semibold",
          ABOVE_NOW,
          density === "narrow" ? "max-w-full overflow-hidden whitespace-nowrap" : "max-w-full truncate",
        )}
      >
        {density === "narrow" ? firstName(customerName) : customerName}
      </span>
      {(!isShort || density === "full") && (
        <span
          className={cn(
            "flex max-w-full min-w-0 items-center gap-1 whitespace-nowrap",
            ABOVE_NOW,
            density !== "narrow" && "text-sm",
          )}
        >
          {status === "solicitada" && density !== "narrow" && (
            <Clock aria-hidden="true" className="size-3.5 shrink-0" />
          )}
          {word}
          {density === "full" && (
            <span className="tabular-nums">· {formatCents(priceCents, { short: true })}</span>
          )}
        </span>
      )}
    </button>
  );
}

function NowLine({ top, now }: { top: number; now: number }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 z-5" style={{ top }}>
      <div className="absolute inset-x-0 -mt-px border-t-2 border-selected" />
      <p className="absolute right-full mr-0 -translate-y-1/2 rounded-sm bg-selected px-1 text-[13px] leading-5 font-medium text-selected-foreground tabular-nums">
        <span className="sr-only">Agora, </span>
        {formatTime(utcToLocal(now).time)}
      </p>
    </div>
  );
}
