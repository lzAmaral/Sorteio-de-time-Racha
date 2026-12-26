"use client";

import type { Account, Agenda, Arena, Booking, Court } from "@racha/contracts";
import {
  availableStarts,
  BLOCK_MINUTES,
  formatTime,
  formatTimeRange,
  freeHoursMessage,
  isRequestExpired,
  occupiesCourt,
  subscriptionStatus,
  utcToLocal,
  whatsAppShareUrl,
} from "@racha/core";
import { cn } from "cn";
import { ChevronDown, Menu } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { CourtHeader } from "@/components/ui/court-header";
import { Segmented } from "@/components/ui/segmented";
import { SlotRow } from "@/components/ui/slot-row";
import { RenewalNotice } from "@/features/assinatura/renewal-notice";
import { arenaUrl } from "@/features/quadra/format";
import { usePanel } from "@/features/quadra/panel";
import { isApiError, messageOf } from "@/lib/api";
import { useNow } from "./clock";
import { readBooking, useAgenda, windowOf, WINDOW_DAYS } from "./data";
import { DayList } from "./day-list";
import type { FreeSlot } from "./day-list";
import { DayNav } from "./day-nav";
import type { View } from "./day-nav";
import { takeForm } from "./form-draft";
import { LazySheet } from "./lazy-sheet";
import {
  capitalized,
  countFree,
  countText,
  courtAgenda,
  dateOf,
  daysFrom,
  freeText,
  isUnpaid,
  releasedOn,
  statusNow,
  summaryOf,
  todayOf,
} from "./model";
import { PendingList } from "./pending-list";
import { sendRelease, startReleases, useReleases } from "./releases";
import type { Opened } from "./sheets";
import { UnsentReleases } from "./unsent-releases";
import { WeekView } from "./week-view";

const loadSheets = () => import("./sheets").then(({ Sheets }) => Sheets);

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
  const [courtId, setCourtId] = useState<string>();
  const court = arena.courts.find(({ id }) => id === courtId) ?? arena.courts[0]!;

  const [opened, setOpened] = useState<Opened | null>(null);
  const [created, setCreated] = useState<Booking>();
  const { gone, dismiss } = useGone(arena.id, agenda, now);
  const aboveRef = useStableScroll();
  const agendaRef = useRef<HTMLElement>(null);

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
    setCourtId(booking.courtId);
    goTo(dateOf(arena, booking));
    setCreated(booking);
  }

  function goToCourt(id: string) {
    setCourtId(id);
    setCreated(undefined);
  }

  const hasFailed = error !== undefined && !isApiError(error, "unauthenticated");
  // Com a mensalidade vencida, a ação da tela é renovar.
  const isOverdue = subscriptionStatus(arena.paidUntil, now).status === "vencida";
  return (
    <>
      <CourtHeader
        title={arena.name}
        action={
          <Button
            size="icon"
            variant="court"
            aria-label="Menu da quadra"
            onClick={() => open({ kind: "menu" })}
          >
            <Menu />
          </Button>
        }
      >
        {arena.courts.length > 1 && (
          <Segmented
            legend="Quadra"
            // Nome comprido ocupa o lugar dele, e a fileira desliza.
            className="mt-4"
            options={arena.courts.map(({ id, name }) => ({ value: id, label: name }))}
            value={court.id}
            onChange={goToCourt}
          />
        )}
      </CourtHeader>
      <main className="flex flex-1 flex-col gap-4 pt-4 pb-6">
        <div ref={aboveRef} className="grid grid-cols-1 gap-4 empty:hidden">
          <RenewalNotice arena={arena} />
          {agenda && hasFailed && (
            <Stale error={error} loadedAt={agenda.loadedAt} isLoading={isLoading} onRetry={reload} />
          )}
          <UnsentReleases arena={arena} agenda={agenda} today={today} />
          {agenda && (
            <PendingList
              arena={arena}
              pending={pending}
              gone={gone}
              empty={
                isWaitingFirst(arena, bookings, now) && !isOverdue ? (
                  <FirstRequest arena={arena} />
                ) : (
                  !hasFailed && <p className="text-muted-foreground">Nenhum pedido para responder.</p>
                )
              }
              today={today}
              now={now}
              onOpen={(booking) => open({ kind: "booking", booking })}
              onDismiss={dismiss}
            />
          )}
        </div>

        {!agenda && hasFailed ? (
          <>
            <Alert variant="destructive" title="Não deu para abrir a agenda">
              {messageOf(error)}
            </Alert>
            <Button size="lg" variant="outline" loading={isLoading} onClick={reload}>
              {isLoading ? "Tentando…" : "Tentar de novo"}
            </Button>
          </>
        ) : (
          <section
            ref={agendaRef}
            tabIndex={-1}
            aria-label={arena.courts.length > 1 ? `Agenda, ${court.name}` : "Agenda"}
            className="grid grid-cols-1 gap-3 outline-none"
          >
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
                days={daysFrom(firstDay, WINDOW_DAYS).map((day) =>
                  summaryOf(courtAgenda(court, bookings, day), day, now),
                )}
                today={today}
                onPick={(day) => {
                  goTo(day);
                  setView("dia");
                }}
              />
            ) : (
              <DayView
                key={`${court.id} ${date}`}
                court={court}
                others={arena.courts.filter(({ id }) => id !== court.id)}
                bookings={bookings}
                date={date}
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
                onCourt={(id) => {
                  goToCourt(id);
                  // O atalho fica no fim do dia: a outra quadra começa do começo.
                  agendaRef.current?.focus({ preventScroll: true });
                  agendaRef.current?.scrollIntoView({ block: "start" });
                }}
              />
            )}
          </section>
        )}
      </main>

      {agenda && (
        <ActionBar className="flex-wrap">
          {view === "dia" && !isLoadingDays && date >= today && (
            <CopyFreeHours arena={arena} bookings={bookings} date={date} isToday={date === today} now={now} />
          )}
          <Button
            size="lg"
            variant={isOverdue ? "outline" : "default"}
            className="flex-1 px-3"
            onClick={() => open({ kind: "form", start: { courtId: court.id, date, startsAt: null } })}
          >
            Nova reserva
          </Button>
        </ActionBar>
      )}

      <LazySheet
        load={loadSheets}
        isOpen={opened !== null}
        onClose={() => setOpened(null)}
        props={{ account, arena, agenda, today, now, opened, onOpen: open, onCreated: showCreated }}
      />
    </>
  );
}

/** Quanto tempo depois de publicar a tela ainda ajuda a conseguir o primeiro pedido. */
const FIRST_DAYS_MS = 7 * 24 * 60 * 60_000;

const isWaitingFirst = ({ publishedAt }: Arena, bookings: readonly Booking[], now: number) =>
  publishedAt !== null &&
  now - publishedAt < FIRST_DAYS_MS &&
  !bookings.some(({ origin }) => origin === "online");

/** Primeiros dias: sem o link na mão dos clientes, nada chega aqui. */
function FirstRequest({ arena }: { arena: Arena }) {
  // A origem conta nas métricas: o WhatsApp não diz de onde a visita veio.
  const message = `Reserve seu horário na ${arena.name}: ${arenaUrl(arena.slug)}?utm_source=whatsapp`;
  return (
    <div className="grid gap-3 py-2">
      <p className="type-display text-balance">Sua página está no ar. Falta o primeiro pedido.</p>
      <p>
        Mande o link para os clientes e ponha no perfil do Instagram. Os pedidos aparecem aqui em cima.
      </p>
      <a
        href={whatsAppShareUrl(message)}
        target="_blank"
        rel="noopener"
        className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
      >
        Mandar o link no WhatsApp
      </a>
    </div>
  );
}

function DayView({
  court,
  others,
  bookings,
  date,
  now,
  created,
  onOpen,
  onPick,
  onCourt,
}: {
  court: Court;
  /** As quadras que não estão na tela. */
  others: readonly Court[];
  bookings: readonly Booking[];
  date: string;
  now: number;
  created: Booking | undefined;
  onOpen: (booking: Booking) => void;
  onPick: (slot: FreeSlot) => void;
  onCourt: (courtId: string) => void;
}) {
  const day = useMemo(() => courtAgenda(court, bookings, date), [court, bookings, date]);
  const summary = summaryOf(day, date, now);
  const released = releasedOn(court, bookings, date);

  // Leva até a reserva que acabou de entrar.
  useEffect(() => {
    if (!created) return;
    requestAnimationFrame(() =>
      document
        .querySelector(`[data-booking="${created.id}"]`)
        ?.scrollIntoView({ block: "center", behavior: "smooth" }),
    );
  }, [created]);

  return (
    <>
      {countFree(summary) > 0 && <p className="text-muted-foreground">{freeText(summary)}</p>}
      <DayList
        day={day}
        date={date}
        now={now}
        from={useQuietNow(now)}
        highlightId={created?.id}
        onOpen={onOpen}
        onPick={onPick}
      />
      {released.length > 0 && <Released bookings={released} onOpen={onOpen} />}
      {others.length > 0 && (
        <OtherCourts courts={others} bookings={bookings} date={date} now={now} onCourt={onCourt} />
      )}
    </>
  );
}

/** Como está o dia nas quadras que não aparecem. Tocar troca a quadra. */
function OtherCourts({
  courts,
  bookings,
  date,
  now,
  onCourt,
}: {
  courts: readonly Court[];
  bookings: readonly Booking[];
  date: string;
  now: number;
  onCourt: (courtId: string) => void;
}) {
  return (
    <section className="mt-3 grid grid-cols-1 gap-3">
      <h3 className="type-title">{courts.length === 1 ? "Na outra quadra" : "Nas outras quadras"}</h3>
      <ul className="grid grid-cols-1 gap-1">
        {courts.map((court) => {
          const day = courtAgenda(court, bookings, date);
          const summary = summaryOf(day, date, now);
          const free = countFree(summary);
          const unpaid = day.bookings.filter((item) => item.endsAt <= now && isUnpaid(item)).length;
          return (
            <li key={court.id}>
              <SlotRow
                variant="booked"
                label={
                  <>
                    <span className="block truncate">{court.name}</span>
                    <span className="block truncate font-normal text-muted-foreground">
                      {countText(summary)}
                      {unpaid > 0 && ` · ${unpaid} a pagar`}
                    </span>
                  </>
                }
                aside={
                  free > 0 ? (
                    <span className="text-success">{free === 1 ? "1 livre" : `${free} livres`}</span>
                  ) : (
                    <span className="text-muted-foreground">
                      {summary.isClosed ? "Fechada" : freeText(summary)}
                    </span>
                  )
                }
                onClick={() => onCourt(court.id)}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Recusadas, canceladas e vencidas do dia, recolhidas no fim. */
function Released({
  bookings,
  onOpen,
}: {
  bookings: readonly Booking[];
  onOpen: (booking: Booking) => void;
}) {
  return (
    <details className="group">
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-lg font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        {bookings.length === 1
          ? `1 ${bookings[0]!.status}`
          : `${bookings.length} recusadas, canceladas ou expiradas`}
        <ChevronDown aria-hidden="true" className="size-5 shrink-0 group-open:rotate-180" />
      </summary>
      <ul>
        {bookings.map((booking) => (
          <li key={booking.id} className="border-b border-divider last:border-b-0">
            <button
              type="button"
              onClick={() => onOpen(booking)}
              className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 py-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="min-w-0">
                <span className="block truncate font-semibold">{booking.customerName}</span>
                <span className="block text-muted-foreground">{formatTimeRange(booking)}</span>
              </span>
              <span className="shrink-0 text-muted-foreground">{capitalized(booking.status)}</span>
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
    <Alert
      variant="pending"
      title={isApiError(error, "offline", "timeout") ? "Sem internet" : "A agenda não atualizou"}
    >
      <div className="flex flex-wrap items-center gap-x-3">
        <p>Mostrando a agenda das {formatTime(utcToLocal(loadedAt).time)}.</p>
        <Button variant="link" disabled={isLoading} onClick={onRetry}>
          {isLoading ? "Tentando…" : "Tentar de novo"}
        </Button>
      </div>
    </Alert>
  );
}

function LoadingDay({ failure }: { failure?: unknown }) {
  if (failure !== undefined) {
    return (
      <Alert variant="destructive" title="Não deu para ver estes dias">
        {messageOf(failure)}
      </Alert>
    );
  }
  return (
    <div role="status" className="grid gap-1">
      <p className="mb-2 text-muted-foreground">Buscando a agenda…</p>
      {[100, 100, 80, 55, 30].map((opacity, i) => (
        <div key={i} className="h-14 rounded-lg bg-muted" style={{ opacity: `${opacity}%` }} />
      ))}
    </div>
  );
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
    let scrolled = window.scrollY;
    const remember = () => {
      scrolled = window.scrollY;
    };
    const observer = new ResizeObserver(() => {
      const grown = element.offsetHeight - height;
      height = element.offsetHeight;
      if (grown === 0) return;
      // Perto do fim, a página que encolhe já sobe um pouco sozinha: esse tanto não conta de novo.
      const clamped = Math.max(0, scrolled - window.scrollY);
      if (element.getBoundingClientRect().bottom - grown - clamped < 0) {
        window.scrollBy(0, grown + clamped);
      }
      remember();
    });
    window.addEventListener("scroll", remember, { passive: true });
    observer.observe(element);
    return () => {
      window.removeEventListener("scroll", remember);
      observer.disconnect();
    };
  }, []);
  return ref;
}

/** Quanto tempo sem toque nem rolagem para a tela poder se mexer sozinha. */
const QUIET_MS = 60_000;

const BLOCK_MS = BLOCK_MINUTES * 60_000;
const floorBlock = (at: number) => at - (at % BLOCK_MS);

/**
 * A meia hora de onde o dia começa na tela. Só anda quando ninguém está mexendo: a cada
 * horário que acaba a lista sobe, e o toque cairia na linha errada.
 */
function useQuietNow(now: number): number {
  const block = floorBlock(now);
  const [shown, setShown] = useState(block);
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
    if (block !== shown && Date.now() - touchedAt.current > QUIET_MS) setShown(block);
  }, [now, block, shown]);
  return shown;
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
