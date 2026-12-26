"use client";

import type { Availability, PublicArena } from "@racha/contracts";
import { formatDate, formatLongDate, formatTime, utcToLocal } from "@racha/core";
import { useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SlotRow } from "@/components/ui/slot-row";
import {
  ArenaHeader,
  ArenaPage,
  BookingSummary,
  countFree,
  DURATIONS,
  fittingDuration,
  NoSlots,
} from "@/features/quadra/arena-page";
import type { BookingChoice, OpenDay, Start } from "@/features/quadra/arena-page";
import { api, isApiError, messageOf } from "@/lib/api";
import type { ApiError } from "@/lib/api";
import { SITE_NAME } from "@/lib/site";
import { changeSearch, idInPath, useAddress } from "./address";
import {
  bookableDays,
  hasStarts,
  RETRY,
  useDay,
  useNextOpenDay,
  useOngoingNight,
  usePrefetchNextDay,
  useToday,
} from "./availability";
import { clearRequest, pendingRequest, savedBookings, savedCustomer, saveRequest } from "./device";
import { dayLabel } from "./labels";
import { LoadProblem, Problem } from "./problem";
import { RequestForm } from "./request-form";
import { SavedBookings } from "./saved-bookings";

/** A página da quadra, `/q/:slug`: escolher um horário livre e pedir a reserva. */
export function ArenaScreen() {
  const address = useAddress();
  if (!address) return <ArenaSkeleton />;
  const slug = idInPath(address);
  return slug ? <Arena key={slug} slug={slug} params={address.searchParams} /> : <UnknownArena />;
}

function Arena({ slug, params }: { slug: string; params: URLSearchParams }) {
  const today = useToday();
  const ongoingNight = useOngoingNight();
  const arena = useSWR<PublicArena, unknown>(
    ["quadra", slug],
    () => api("GET /api/public/arenas/:slug", { params: { slug } }),
    RETRY,
  );
  const [customer, setCustomer] = useState(() => savedCustomer() ?? { name: "", phone: "" });
  const [startsAt, setStartsAt] = useState<number | null>(null);
  /** Por que o pedido foi recusado, até a pessoa escolher de novo. */
  const [refusal, setRefusal] = useState<string>();
  /** A tela do pedido entrou no histórico agora, então voltar no navegador sai dela. */
  const hasPushed = useRef(false);

  const durationMinutes =
    DURATIONS.find((minutes) => String(minutes) === params.get("duracao")) ?? 60;

  // Depois da meia-noite, os horários da noite em curso são de ontem.
  const night = useDay(slug, ongoingNight < today ? ongoingNight : null);
  const firstDay = night.data && hasStarts(night.data) ? ongoingNight : today;
  const days = useMemo(() => bookableDays(firstDay), [firstDay]);

  // Sem dia no endereço, abre hoje ou, se hoje não tem mais nada, no próximo com horário.
  const asked = days.find((day) => day === params.get("dia"));
  const current = useDay(slug, asked ?? today);
  const isTodayOver = !asked && !!current.data && !hasStarts(current.data);
  const accepts = arena.data?.acceptingBookings ?? true;
  const firstOpen = useNextOpenDay(slug, isTodayOver && accepts ? today : null, null);
  const date = asked ?? firstOpen.data ?? today;
  const day = useDay(slug, date);
  usePrefetchNextDay(slug, accepts ? day.data : undefined);

  const courts = arena.data?.courts ?? [];
  const court =
    courts.find(({ id }) => id === params.get("quadra")) ??
    courts.find(({ id }) => day.data && hasStarts(day.data, id)) ??
    courts[0];
  const isSearching = isTodayOver && firstOpen.data === undefined && !firstOpen.error;
  const openDay = (!isSearching && dayAt(day.data, court?.id)) || null;

  // O preço depende da duração. O da próxima meia hora já fica pronto, para o "+" não esperar.
  const minutes = fittingDuration({ startsAt, durationMinutes }, openDay);
  const next = minutes && DURATIONS[DURATIONS.indexOf(minutes) + 1];
  const priced = useDay(slug, minutes ? date : null, minutes ?? 60);
  useDay(slug, next ? date : null, next || 60);
  const start = priced.data?.courts
    .find(({ courtId }) => courtId === court?.id)
    ?.starts.find((start) => start.startsAt === startsAt);

  const nextOpen = useNextOpenDay(
    slug,
    asked && accepts && court && openDay?.starts.length === 0 ? date : null,
    court?.id ?? null,
  );
  const nextDate = asked ? nextOpen.data : firstOpen.data;
  const nextDay = useDay(slug, nextDate ?? null);

  const isRequesting = params.get("etapa") === "pedido";
  const request = useMemo(() => (isRequesting ? pendingRequest(slug) : null), [isRequesting, slug]);

  const name = arena.data?.name;
  useEffect(() => {
    if (name) document.title = `${name} — ${SITE_NAME}`;
  }, [name]);

  // Endereço do pedido sem pedido: a aba foi restaurada, ou o link foi copiado daqui.
  useEffect(() => {
    if (isRequesting && !request) changeSearch({ etapa: null });
  }, [isRequesting, request]);

  if (!arena.data) {
    if (isApiError(arena.error, "not_found", "invalid_input")) return <UnknownArena />;
    return arena.error ? (
      <LoadProblem
        error={arena.error}
        isLoading={arena.isValidating}
        onRetry={() => void arena.mutate()}
      />
    ) : (
      <ArenaSkeleton />
    );
  }
  const saved = <SavedBookings bookings={savedBookings(slug)} />;
  if (!arena.data.acceptingBookings || !court) {
    return (
      <main className="flex-1 pb-8">
        <ArenaHeader arena={arena.data} />
        {saved}
        <Alert className="mt-6" title="A página não está recebendo reservas agora">
          Para reservar, fale direto com a quadra.
        </Alert>
      </main>
    );
  }

  const choice: BookingChoice = { date, courtId: court.id, durationMinutes, startsAt };

  /** Fixa tudo no endereço: a partir daqui, nada muda sem a pessoa escolher. */
  function change({ startsAt, ...changes }: Partial<BookingChoice>) {
    const next = { ...choice, ...changes };
    changeSearch({
      dia: next.date,
      quadra: courts.length > 1 ? next.courtId : null,
      duracao: next.durationMinutes === 60 ? null : String(next.durationMinutes),
    });
    // Outra quadra mantém a hora, se ela também estiver livre.
    if (startsAt || changes.date) setStartsAt(startsAt ?? null);
    setRefusal(undefined);
  }

  function openRequest(start: Start) {
    saveRequest({
      slug,
      courtId: court!.id,
      courtName: court!.name,
      durationMinutes: minutes!,
      start,
    });
    setRefusal(undefined);
    hasPushed.current = true;
    changeSearch({ etapa: "pedido" }, "push");
  }

  function closeRequest() {
    if (hasPushed.current) window.history.back();
    else changeSearch({ etapa: null });
    hasPushed.current = false;
  }

  function refuse(error: ApiError) {
    clearRequest();
    setStartsAt(null);
    setRefusal(
      error.code === "not_found" ? "Essa quadra saiu da página. Escolha de novo." : error.message,
    );
    void day.mutate();
    void arena.mutate();
    closeRequest();
  }

  if (request) {
    return (
      <RequestForm
        arena={arena.data}
        request={request}
        customer={customer}
        onCustomerChange={setCustomer}
        onBack={closeRequest}
        onRefused={refuse}
      />
    );
  }

  const otherCourt = courts.find(({ id }) => day.data && hasStarts(day.data, id));
  const failed = !openDay && !!day.error;
  return (
    <>
      <main className="flex-1">
        <ArenaPage
          arena={arena.data}
          today={today}
          days={days}
          choice={choice}
          onChange={change}
          day={failed ? NOTHING : openDay}
          saved={saved}
          empty={
            failed ? (
              <NotLoaded
                error={day.error}
                isLoading={day.isValidating}
                onRetry={() => void day.mutate()}
              />
            ) : (
              <NoStarts
                date={date}
                today={today}
                isClosed={openDay?.open.length === 0}
                courtName={courts.length > 1 ? court.name : undefined}
                otherCourt={otherCourt && { ...otherCourt, free: freeAt(day.data, otherCourt.id) }}
                nextDate={nextDate}
                nextFree={freeAt(nextDay.data, asked ? court.id : undefined)}
                isSearching={nextOpen.isLoading}
                onChange={change}
              />
            )
          }
          notice={
            refusal ? (
              <Refusal>{refusal}</Refusal>
            ) : (
              isTodayOver &&
              firstOpen.data && (
                <p>Hoje não tem mais horário livre. Estes são de {dayInText(firstOpen.data)}.</p>
              )
            )
          }
        />
      </main>
      <ActionBar>
        <div className="min-w-0 flex-1" aria-live="polite">
          {startsAt !== null && !start ? (
            <p className="text-muted-foreground">
              {openDay && !minutes
                ? `${formatTime(utcToLocal(startsAt).time)} não está livre. Escolha outro.`
                : "Conferindo o horário…"}
            </p>
          ) : (
            <BookingSummary
              start={start}
              today={today}
              courtName={courts.length > 1 ? court.name : undefined}
            />
          )}
        </div>
        <Button size="lg" disabled={!start} onClick={() => start && openRequest(start)}>
          Reservar
        </Button>
      </ActionBar>
    </>
  );
}

const NOTHING: OpenDay = { open: [], starts: [], bookableFrom: 0 };

/** A quadra dentro da resposta do dia. */
function dayAt(day: Availability | undefined, courtId: string | undefined): OpenDay | null {
  const court = day?.courts.find((court) => court.courtId === courtId);
  return court ? { ...court, bookableFrom: day!.bookableFrom } : null;
}

/** Quantos horários livres o dia tem, em uma quadra ou na que tiver mais. */
const freeAt = (day: Availability | undefined, courtId?: string): number | undefined =>
  day &&
  Math.max(
    ...(courtId ? [courtId] : day.courts.map(({ courtId }) => courtId)).map((id) => {
      const court = dayAt(day, id);
      return court ? countFree(court) : 0;
    }),
  );

/** "amanhã, qua., 23/12" ou "sex., 25/12". */
function dayInText(date: string): string {
  const label = dayLabel(date);
  return label === "amanhã" ? `amanhã, ${formatDate(date)}` : label;
}

/** Dia sem horário nunca é o fim do caminho: mostra o que está livre mais perto. */
function NoStarts({
  date,
  today,
  isClosed,
  courtName,
  otherCourt,
  nextDate,
  nextFree,
  isSearching,
  onChange,
}: {
  date: string;
  today: string;
  /** Não abre nesse dia, que é diferente de estar cheia. */
  isClosed: boolean;
  /** Só quando a página tem mais de uma quadra. */
  courtName?: string;
  /** Outra quadra com horário no mesmo dia. */
  otherCourt?: { id: string; name: string; free?: number };
  nextDate: string | null | undefined;
  nextFree?: number;
  isSearching: boolean;
  onChange: (change: Partial<BookingChoice>) => void;
}) {
  const weekday = date === today ? "hoje" : formatLongDate(date).split(",")[0]!;
  const title = isClosed
    ? `${courtName ?? "A quadra"} não abre ${weekday}`
    : `Sem horário livre ${weekday}${courtName ? ` na ${courtName}` : ""}`;
  return (
    <NoSlots title={title}>
      {(otherCourt || nextDate || isSearching) && (
        <p className="text-muted-foreground">O mais perto que tem:</p>
      )}
      {otherCourt && (
        <SlotRow
          variant="free"
          label={`Ver ${otherCourt.name} no mesmo dia`}
          aside={freeLabel(otherCourt.free)}
          onClick={() => onChange({ courtId: otherCourt.id })}
        />
      )}
      {/* O lugar já fica guardado, para a tela não pular quando a busca termina. */}
      {isSearching && (
        <p role="status" className="flex h-14 items-center rounded-lg bg-muted px-4 text-muted-foreground">
          Procurando outro dia…
        </p>
      )}
      {nextDate && (
        <SlotRow
          variant="free"
          label={`Ver ${dayInText(nextDate)}`}
          aside={freeLabel(nextFree)}
          onClick={() => onChange({ date: nextDate })}
        />
      )}
      {nextDate === null && <p>Os próximos 7 dias também estão sem horário.</p>}
    </NoSlots>
  );
}

const freeLabel = (free: number | undefined) =>
  free ? `${free} ${free === 1 ? "livre" : "livres"}` : undefined;

function NotLoaded({
  error,
  isLoading,
  onRetry,
}: {
  error: unknown;
  isLoading: boolean;
  onRetry: () => void;
}) {
  return (
    <>
      <Alert variant="destructive" title="Não deu para ver os horários">
        {messageOf(error)}
      </Alert>
      <Button variant="outline" size="lg" loading={isLoading} onClick={onRetry}>
        {isLoading ? "Tentando…" : "Tentar de novo"}
      </Button>
    </>
  );
}

/** Traz o aviso para a tela: a pessoa volta do pedido, e os horários ficam embaixo. */
function Refusal({ children }: { children: React.ReactNode }) {
  const notice = useRef<HTMLDivElement>(null);
  // Com chaves: navegador novo devolve uma Promise aqui, e o React a chamaria ao sair da tela.
  useEffect(() => {
    notice.current?.scrollIntoView({ block: "center" });
  }, []);
  return (
    <div ref={notice}>
      <Alert variant="destructive">{children}</Alert>
    </div>
  );
}

function UnknownArena() {
  return (
    <Problem title="Quadra não encontrada">
      <p>
        O endereço pode ter mudado. Peça o link de novo para a quadra.
      </p>
    </Problem>
  );
}

/** Mesmos lugares da página pronta. Também é o que aparece antes de o JavaScript chegar. */
function ArenaSkeleton() {
  return (
    <main role="status" aria-label="Carregando a página da quadra" className="flex-1">
      <div className="-mx-4 h-40 bg-primary px-4 pt-6">
        <div className="h-8 w-3/5 rounded-sm bg-primary-hover" />
        <div className="mt-3 h-5 w-4/5 rounded-sm bg-primary-hover" />
      </div>
      <div className="-mx-4 h-14 border-b" />
      <div className="grid gap-1 pt-14">
        {[100, 100, 80, 55, 30].map((opacity, i) => (
          <div key={i} className="h-14 rounded-lg bg-muted" style={{ opacity: `${opacity}%` }} />
        ))}
      </div>
    </main>
  );
}
