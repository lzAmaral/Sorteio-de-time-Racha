"use client";

import type { Account, Agenda, Arena, Booking } from "@racha/contracts";
import {
  availableStarts,
  formatTime,
  formatTimeRange,
  freeHoursMessage,
  isRequestExpired,
  occupiesCourt,
  utcToLocal,
} from "@racha/core";
import type { PeriodSummary } from "@racha/core";
import { ChevronDown, Menu, Plus, WifiOff } from "lucide-react";
import { cn } from "cn";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ComponentType } from "react";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { BrandHeader } from "@/features/quadra/brand-header";
import { arenaUrl } from "@/features/quadra/format";
import { usePanel } from "@/features/quadra/panel";
import { statusOf } from "@/features/quadra/situation";
import { isApiError, messageOf } from "@/lib/api";
import { useNow } from "./clock";
import { readBooking, useAgenda, windowOf, WINDOW_DAYS } from "./data";
import { DayNav, PeriodBar } from "./day-nav";
import type { View } from "./day-nav";
import { DayTimeline } from "./day-timeline";
import type { FreeSlot } from "./day-timeline";
import { takeForm } from "./form-draft";
import {
  capitalized,
  columnsOf,
  courtName,
  dateOf,
  daysFrom,
  releasedOn,
  statusNow,
  summaryOf,
  todayOf,
} from "./model";
import type { Column } from "./model";
import { PendingList } from "./pending-list";
import { sendRelease, startReleases, useReleases } from "./releases";
import { floorHour } from "./scale";
import type { Opened, SheetsProps } from "./sheets";
import { UnsentReleases } from "./unsent-releases";
import { WeekView } from "./week-view";

/** Início do painel com a página no ar: o que falta responder e, depois, o dia. */
export function AgendaScreen({ account, arena }: { account: Account; arena: Arena }) {
  const now = useNow();
  const today = todayOf(arena.courts, now);
  const [view, setView] = useState<View>("dia");
  // Nulo acompanha hoje: na virada da noite, a agenda aberta passa para o dia novo sozinha.
  const [chosenDate, setChosenDate] = useState<string | null>(null);
  const date = chosenDate ?? today;
  const firstDay = windowOf(date, today);
  const { agenda, isLoadingDays, error, isLoading, reload } = useAgenda(arena.id, firstDay);
  const releases = useReleases();

  const [opened, setOpened] = useState<Opened | null>(null);
  const [created, setCreated] = useState<Booking>();
  const { Sheets, isLate, load } = useSheets(opened !== null);
  const { gone, dismiss } = useGone(arena.id, agenda, now);
  const aboveRef = useStableScroll();

  useEffect(() => startReleases(account.id), [account.id]);

  // Volta do login no meio de uma reserva: o formulário abre como estava.
  useEffect(() => {
    const start = takeForm(account.id);
    if (start) setOpened({ kind: "form", start });
  }, [account.id]);

  // Sem sessão, a entrada toma o lugar da agenda. Com a folha aberta, quem avisa é ela.
  const { reload: reloadPanel } = usePanel();
  const isSignedOut = isApiError(error, "unauthenticated") && opened === null;
  useEffect(() => {
    if (isSignedOut) reloadPanel();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `reloadPanel` muda a cada desenho.
  }, [isSignedOut]);

  const bookings = useMemo(
    () => (agenda?.bookings ?? []).map((booking) => statusNow(booking, now, releases)),
    [agenda, now, releases],
  );
  const pending = (agenda?.pending ?? []).filter(
    (booking) => statusNow(booking, now, releases).status === "solicitada",
  );

  function open(next: Opened | null) {
    setCreated(undefined);
    if (next?.kind === "booking") dismiss(next.booking.id);
    // O menu leva para outras telas e para a saída da conta: não sobra recusa por enviar.
    if (next?.kind === "menu") {
      releases.filter(({ state }) => state === "waiting").forEach(({ bookingId }) => void sendRelease(bookingId));
    }
    setOpened(next);
  }

  function goTo(next: string) {
    setChosenDate(next === today ? null : next);
    setCreated(undefined);
  }

  function showCreated(booking: Booking) {
    setOpened(null);
    setView("dia");
    goTo(dateOf(arena, booking));
    setCreated(booking);
  }

  function startBooking() {
    const columns = columnsOf(arena, bookings, date);
    const next = columns
      .flatMap(({ court, free }) => free.map((slot) => ({ ...slot, courtId: court.id })))
      .filter(({ endsAt }) => endsAt > now)
      .sort((a, b) => a.startsAt - b.startsAt)[0];
    open({ kind: "form", start: { courtId: next?.courtId ?? arena.courts[0]!.id, date, startsAt: null } });
  }

  const isBroken = agenda === undefined && error !== undefined && !isApiError(error, "unauthenticated");
  return (
    <>
      <BrandHeader title={arena.name}>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Menu da quadra"
          className="-mr-2.5"
          onClick={() => open({ kind: "menu" })}
        >
          <Menu className="size-5" />
        </Button>
      </BrandHeader>
      <main className="flex flex-1 flex-col gap-4 pb-6">
        <div ref={aboveRef} className="grid grid-cols-1 gap-4">
          {statusOf(arena) === "expired" && <RenewNotice />}
          {agenda && error !== undefined && !isApiError(error, "unauthenticated") && (
            <Stale error={error} loadedAt={agenda.loadedAt} isLoading={isLoading} onRetry={reload} />
          )}
          <UnsentReleases arena={arena} agenda={agenda} today={today} />
  
          {!agenda && !isBroken && <div className="h-6 w-3/5 animate-pulse rounded-lg bg-muted" />}
          {agenda && (
            <PendingList
              arena={arena}
              pending={pending}
              gone={gone}
              today={today}
              now={now}
              onOpen={(booking) => open({ kind: "booking", booking })}
              onDismiss={dismiss}
            />
          )}
        </div>

        {isBroken ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 pb-16 text-center">
            <WifiOff aria-hidden="true" className="size-8 text-muted-foreground" />
            <p className="text-lg text-balance">{messageOf(error)}</p>
            <Button size="lg" variant="outline" loading={isLoading} onClick={reload}>
              {isLoading ? "Tentando…" : "Tentar de novo"}
            </Button>
          </div>
        ) : (
          <section aria-label="Agenda" className="border-t pt-2">
            <DayNav
              view={view}
              date={date}
              firstDay={firstDay}
              today={today}
              onView={setView}
              onDate={goTo}
            />
            {!agenda || isLoadingDays ? (
              <LoadingDay failure={isLoadingDays ? error : undefined} />
            ) : view === "semana" ? (
              <WeekView
                days={daysFrom(firstDay, WINDOW_DAYS).map((day) => summaryOf(arena, bookings, day, now))}
                today={today}
                onPick={(day) => {
                  goTo(day);
                  setView("dia");
                }}
              />
            ) : (
              <DayView
                key={date}
                arena={arena}
                bookings={bookings}
                date={date}
                isToday={date === today}
                now={now}
                created={created}
                onOpen={(booking) => open({ kind: "booking", booking })}
                onPick={({ courtId, startsAt, endsAt }) =>
                  open({
                    kind: "form",
                    start: {
                      courtId,
                      date,
                      startsAt,
                      durationMinutes: Math.min(60, (endsAt - startsAt) / 60_000),
                    },
                  })
                }
              />
            )}
          </section>
        )}
      </main>

      {agenda && (
        <ActionBar className="flex-wrap gap-2">
          {view === "dia" && !isLoadingDays && date >= today && (
            <CopyFreeHours arena={arena} bookings={bookings} date={date} isToday={date === today} now={now} />
          )}
          <Button size="lg" className="flex-1 px-3" onClick={startBooking}>
            <Plus /> Nova reserva
          </Button>
        </ActionBar>
      )}

      {Sheets ? (
        <Sheets
          account={account}
          arena={arena}
          agenda={agenda}
          today={today}
          now={now}
          opened={opened}
          onOpen={open}
          onCreated={showCreated}
        />
      ) : (
        opened && <OpeningSheet isLate={isLate} onRetry={load} onClose={() => setOpened(null)} />
      )}
    </>
  );
}

function DayView({
  arena,
  bookings,
  date,
  isToday,
  now,
  created,
  onOpen,
  onPick,
}: {
  arena: Arena;
  bookings: readonly Booking[];
  date: string;
  isToday: boolean;
  now: number;
  created: Booking | undefined;
  onOpen: (booking: Booking) => void;
  onPick: (slot: FreeSlot) => void;
}) {
  const columns = useMemo(() => columnsOf(arena, bookings, date), [arena, bookings, date]);
  const { periods, isClosed } = summaryOf(arena, bookings, date, now);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [showEarlier, setShowEarlier] = useState(false);
  const hour = useQuietHour(now);

  const earlier = isToday ? earlierThan(columns, hour) : null;
  const isFolded = earlier !== null && !showEarlier;
  const released = releasedOn(arena, bookings, date);
  const isEmpty = columns.every(({ open, bookings }) => open.length === 0 && bookings.length === 0);

  // Leva até a reserva que acabou de entrar.
  useEffect(() => {
    if (!created) return;
    document
      .querySelector(`[data-booking="${created.id}"]`)
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [created]);

  function showPeriod({ firstFreeAt }: PeriodSummary) {
    setFocusedId(null);
    // Espera as outras quadras voltarem, se só uma estava aberta.
    requestAnimationFrame(() =>
      document
        .querySelector(`[data-free="${firstFreeAt}"]`)
        ?.scrollIntoView({ block: "start", behavior: "smooth" }),
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3">
      {periods.length > 0 && <PeriodBar periods={periods} onPick={showPeriod} />}
      {isClosed && (
        <p className="rounded-lg bg-muted px-3 py-4 text-center text-muted-foreground">
          {isEmpty ? "Fechado neste dia." : "Fechado neste dia, mas há reserva marcada."}
        </p>
      )}
      {earlier?.label && (
        <Button
          variant="ghost"
          className="-mx-2 -mb-2 justify-start px-2 text-muted-foreground"
          aria-expanded={showEarlier}
          onClick={() => setShowEarlier(!showEarlier)}
        >
          <ChevronDown className={showEarlier ? "rotate-180" : undefined} />
          {showEarlier ? "Esconder o que passou" : `Mais cedo: ${earlier.label}`}
        </Button>
      )}
      {!isEmpty && (
        <DayTimeline
          columns={columns}
          from={isFolded ? earlier.until : undefined}
          now={now}
          highlightId={created?.id}
          focusedId={focusedId}
          onFocus={setFocusedId}
          onOpen={onOpen}
          onPick={onPick}
        />
      )}
      {released.length > 0 && <Released arena={arena} bookings={released} onOpen={onOpen} />}
    </div>
  );
}

/**
 * O que já acabou hoje fica recolhido, para a tela começar em agora. O corte respeita o jogo
 * em andamento. Nulo se não há o que recolher, ou se o dia inteiro já passou.
 */
function earlierThan(columns: readonly Column[], hour: number) {
  const bookings = columns.flatMap(({ bookings }) => bookings);
  const running = bookings.filter(({ startsAt, endsAt }) => startsAt < hour && hour < endsAt);
  const until = Math.min(hour, ...running.map(({ startsAt }) => startsAt));
  const all = [...bookings, ...columns.flatMap(({ open }) => open)];
  if (!all.some(({ startsAt }) => startsAt < until)) return null;
  if (!all.some(({ endsAt }) => endsAt > until)) return null;
  const past = bookings.filter(({ endsAt }) => endsAt <= until);
  const unpaid = past.filter(({ paidAt, status }) => paidAt === null && status !== "solicitada");
  const label = past.length > 0 && [
    past.length === 1 ? "1 reserva" : `${past.length} reservas`,
    unpaid.length > 0 && `${unpaid.length} a pagar`,
  ]
    .filter(Boolean)
    .join(", ");
  return { until, label };
}

/** Recusadas, canceladas e vencidas do dia, recolhidas no fim. */
function Released({
  arena,
  bookings,
  onOpen,
}: {
  arena: Arena;
  bookings: readonly Booking[];
  onOpen: (booking: Booking) => void;
}) {
  return (
    <details className="group">
      <summary className="-mx-2 flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-2 font-medium text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
        {bookings.length === 1
          ? `1 ${bookings[0]!.status}`
          : `${bookings.length} recusadas, canceladas ou expiradas`}
      </summary>
      <ul className="divide-y border-y">
        {bookings.map((booking) => (
          <li key={booking.id}>
            <button
              type="button"
              onClick={() => onOpen(booking)}
              className="flex min-h-13 w-full items-center justify-between gap-3 py-2 text-left leading-snug outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{booking.customerName}</span>
                <span className="block truncate text-sm text-muted-foreground tabular-nums">
                  {formatTimeRange(booking)}
                  {arena.courts.length > 1 && ` · ${courtName(arena, booking.courtId)}`}
                </span>
              </span>
              <span className="shrink-0 text-sm text-muted-foreground">{capitalized(booking.status)}</span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Os horários livres do dia à vista, prontos para colar na conversa. */
function CopyFreeHours({
  arena,
  bookings,
  date,
  isToday,
  now,
}: {
  arena: Arena;
  bookings: readonly Booking[];
  date: string;
  isToday: boolean;
  now: number;
}) {
  const text = useMemo(() => {
    const courts = arena.courts.map(({ id, name, openingHours }) => ({
      name,
      starts: availableStarts({
        openingHours,
        busy: bookings.filter(({ courtId, status }) => courtId === id && occupiesCourt(status)),
        date,
        durationMinutes: 60,
        now,
      }),
    }));
    return freeHoursMessage({
      arenaName: arena.name,
      date,
      today: utcToLocal(now).date,
      courts,
      // A origem conta nas métricas: o WhatsApp não diz de onde a visita veio.
      url: `${arenaUrl(arena.slug)}?utm_source=whatsapp`,
    });
  }, [arena, bookings, date, now]);

  return (
    <CopyButton
      size="lg"
      variant="outline"
      className="flex-1 px-3"
      aria-label={isToday ? "Copiar horários livres de hoje" : "Copiar horários livres deste dia"}
      text={text}
    >
      Copiar livres
    </CopyButton>
  );
}

function RenewNotice() {
  return (
    <Alert variant="destructive">
      <p>
        <strong className="font-semibold">Mensalidade vencida.</strong> Sua página abre, mas não aceita
        pedidos novos. A agenda continua funcionando.
      </p>
      <Link
        href="/painel/assinatura"
        className={cn(buttonVariants({ variant: "outline", className: "mt-2.5 w-full text-foreground" }))}
      >
        Renovar mensalidade
      </Link>
    </Alert>
  );
}

/** A última agenda recebida continua na tela, com a hora dela. */
function Stale({
  error,
  loadedAt,
  isLoading,
  onRetry,
}: {
  error: unknown;
  loadedAt: number;
  isLoading: boolean;
  onRetry: () => void;
}) {
  return (
    <Alert variant="destructive">
      {isApiError(error, "offline", "timeout") ? "Sem internet." : "A agenda não atualizou."} Mostrando a das{" "}
      {formatTime(utcToLocal(loadedAt).time)}.{" "}
      <button
        type="button"
        disabled={isLoading}
        onClick={onRetry}
        className="relative font-medium underline underline-offset-4 after:absolute after:-inset-x-2 after:-inset-y-3"
      >
        {isLoading ? "Tentando…" : "Tentar de novo"}
      </button>
    </Alert>
  );
}

function LoadingDay({ failure }: { failure?: unknown }) {
  if (failure !== undefined) {
    return <p className="rounded-lg bg-muted px-3 py-4 text-center text-muted-foreground">{messageOf(failure)}</p>;
  }
  return (
    <div role="status" aria-label="Carregando a agenda" className="grid gap-3">
      <div className="h-12 animate-pulse rounded-lg bg-muted" />
      <div className="h-24 animate-pulse rounded-lg bg-muted" />
      <div className="h-13 animate-pulse rounded-lg bg-muted" />
      <div className="h-36 animate-pulse rounded-lg bg-muted" />
    </div>
  );
}

/** Responde ao toque enquanto o resto da tela chega pela rede. */
function OpeningSheet({
  isLate,
  onRetry,
  onClose,
}: {
  isLate: boolean;
  onRetry: () => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/45" onClick={onClose}>
      <div
        role="status"
        className="mx-auto grid min-h-40 w-full max-w-md place-items-center gap-3 rounded-t-xl bg-background p-4 text-center"
        onClick={(event) => event.stopPropagation()}
      >
        {isLate ? (
          <>
            <p>Sem internet para abrir. Confira a conexão.</p>
            <Button variant="outline" onClick={onRetry}>
              Tentar de novo
            </Button>
          </>
        ) : (
          "Abrindo…"
        )}
      </div>
    </div>
  );
}

/** Busca as folhas quando a tela sossega, ou na hora em que a pessoa toca em algo. */
function useSheets(isNeeded: boolean) {
  const [Sheets, setSheets] = useState<ComponentType<SheetsProps>>();
  const [isLate, setLate] = useState(false);

  function load() {
    setLate(false);
    import("./sheets").then(
      (module) => setSheets(() => module.Sheets),
      () => setLate(true),
    );
  }

  useEffect(() => {
    if (Sheets) return;
    if (isNeeded) return load();
    const timer = setTimeout(load, 300);
    return () => clearTimeout(timer);
  }, [isNeeded, Sheets]);
  return { Sheets, isLate, load };
}

/**
 * O que fica acima da agenda cresce e encolhe sozinho: chega pedido, outro vence. Quem já
 * rolou até o dia não pode ver a tela pular. O Chrome compensa sozinho; o Safari, não.
 */
function useStableScroll() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || CSS.supports("overflow-anchor", "auto")) return;
    let height = element.offsetHeight;
    const observer = new ResizeObserver(() => {
      const grown = element.offsetHeight - height;
      height = element.offsetHeight;
      if (grown !== 0 && element.getBoundingClientRect().bottom - grown < 0) window.scrollBy(0, grown);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return ref;
}

/** Quanto tempo sem toque nem rolagem para a tela poder se mexer sozinha. */
const QUIET_MS = 60_000;

/**
 * A hora cheia de onde o dia começa na tela. Só anda quando ninguém está mexendo: a cada hora
 * a lista sobe, e o toque cairia no horário errado.
 */
function useQuietHour(now: number): number {
  const [hour, setHour] = useState(() => floorHour(now));
  const touchedAt = useRef(0);
  useEffect(() => {
    const touch = () => {
      touchedAt.current = Date.now();
    };
    const events = ["pointerdown", "scroll", "keydown"] as const;
    events.forEach((name) => window.addEventListener(name, touch, { passive: true }));
    return () => events.forEach((name) => window.removeEventListener(name, touch));
  }, []);
  useEffect(() => {
    if (floorHour(now) !== hour && Date.now() - touchedAt.current > QUIET_MS) setHour(floorHour(now));
  }, [now, hour]);
  return hour;
}

/** Pedido que saiu da lista sem o dono responder. */
export interface Gone {
  booking: Booking;
  reason: "expirada" | "cancelada";
}

function goneReason(booking: Booking, now: number): Gone["reason"] | undefined {
  if (isRequestExpired(booking, now) || booking.status === "expirada") return "expirada";
  // Pedido o dono recusa; quem cancela é o cliente.
  return booking.status === "cancelada" ? "cancelada" : undefined;
}

/** Guarda o pedido que venceu ou que o cliente cancelou com a tela aberta, até a pessoa ver. */
function useGone(arenaId: string, agenda: Agenda | undefined, now: number) {
  const [gone, setGone] = useState<readonly Gone[]>([]);
  const previous = useRef<readonly Booking[]>([]);

  useEffect(() => {
    if (!agenda) return;
    const waiting = agenda.pending.filter((booking) => !isRequestExpired(booking, now));
    const left = previous.current.filter(({ id }) => !waiting.some((booking) => booking.id === id));
    previous.current = waiting;
    const add = (booking: Booking) => {
      const reason = goneReason(booking, now);
      if (reason) setGone((list) => [...list, { booking, reason }]);
    };
    for (const old of left) {
      const booking = agenda.bookings.find(({ id }) => id === old.id);
      if (booking || isRequestExpired(old, now)) add(booking ?? old);
      // Pedido para outra semana: a agenda à vista não diz o que houve com ele.
      else readBooking(arenaId, old).then((found) => found && add(found), () => {});
    }
  }, [arenaId, agenda, now]);

  return {
    gone,
    dismiss: (bookingId: string) =>
      setGone((list) =>
        list.some(({ booking }) => booking.id === bookingId)
          ? list.filter(({ booking }) => booking.id !== bookingId)
          : list,
      ),
  };
}
