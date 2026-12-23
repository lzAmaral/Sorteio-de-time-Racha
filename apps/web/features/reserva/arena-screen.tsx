"use client";

import type { PublicArena } from "@racha/contracts";
import { formatDate, formatTime, utcToLocal } from "@racha/core";
import { useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ArenaHeader, ArenaPage, BookingSummary, DURATIONS } from "@/features/quadra/arena-page";
import type { BookingChoice, Duration, Start } from "@/features/quadra/arena-page";
import { formatMinutes } from "@/features/quadra/format";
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
  const night = useDay(slug, ongoingNight < today ? ongoingNight : null, durationMinutes);
  const firstDay = night.data && hasStarts(night.data) ? ongoingNight : today;
  const days = useMemo(() => bookableDays(firstDay), [firstDay]);

  // Sem dia no endereço, abre hoje ou, se hoje não tem mais nada, no próximo com horário.
  const asked = days.find((day) => day === params.get("dia"));
  const current = useDay(slug, asked ?? today, durationMinutes);
  const isTodayOver = !asked && !!current.data && !hasStarts(current.data);
  const accepts = arena.data?.acceptingBookings ?? true;
  const firstOpen = useNextOpenDay(
    slug,
    isTodayOver && accepts ? today : null,
    durationMinutes,
    null,
  );
  const date = asked ?? firstOpen.data ?? today;
  const day = useDay(slug, date, durationMinutes);
  usePrefetchNextDay(slug, accepts ? day.data : undefined);

  const courts = arena.data?.courts ?? [];
  const court =
    courts.find(({ id }) => id === params.get("quadra")) ??
    courts.find(({ id }) => day.data && hasStarts(day.data, id)) ??
    courts[0];
  const isSearching = isTodayOver && firstOpen.data === undefined && !firstOpen.error;
  const starts =
    (!isSearching && day.data?.courts.find(({ courtId }) => courtId === court?.id)?.starts) || null;
  const start = starts?.find((start) => start.startsAt === startsAt);

  const nextOpen = useNextOpenDay(
    slug,
    asked && accepts && court && starts?.length === 0 ? date : null,
    durationMinutes,
    court?.id ?? null,
  );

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
  const bookings = <SavedBookings bookings={savedBookings(slug)} />;
  if (!arena.data.acceptingBookings || !court) {
    return (
      <main className="flex-1 pt-5 pb-8">
        {bookings}
        <ArenaHeader arena={arena.data} />
        <Alert className="mt-6">
          Esta quadra não está recebendo pedidos pela página agora. Para reservar, fale direto com
          ela.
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
    // Outra quadra ou duração mantém a hora, se ela também estiver livre.
    if (startsAt || changes.date) setStartsAt(startsAt ?? null);
    setRefusal(undefined);
  }

  function openRequest(start: Start) {
    saveRequest({ slug, courtId: court!.id, courtName: court!.name, durationMinutes, start });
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
  return (
    <>
      <main className="flex-1 pt-5 pb-8">
        {bookings}
        <ArenaPage
          arena={arena.data}
          today={today}
          days={days}
          choice={choice}
          onChange={change}
          starts={starts ?? (day.error ? [] : null)}
          emptyMessage={
            starts ? (
              <NoStarts
                durationMinutes={durationMinutes}
                courtName={courts.length > 1 ? court.name : undefined}
                otherCourt={otherCourt}
                nextDate={asked ? nextOpen.data : firstOpen.data}
                isSearching={nextOpen.isLoading}
                onChange={change}
              />
            ) : (
              <NotLoaded
                error={day.error}
                isLoading={day.isValidating}
                onRetry={() => void day.mutate()}
              />
            )
          }
          notice={
            refusal ? (
              <Refusal>{refusal}</Refusal>
            ) : (
              isTodayOver &&
              firstOpen.data && (
                <p className="-mb-2">
                  Hoje não tem mais horário livre. Estes são de {dayInText(firstOpen.data)}.
                </p>
              )
            )
          }
        />
      </main>
      <ActionBar>
        <div className="min-w-0 flex-1" aria-live="polite">
          {startsAt !== null && !start ? (
            <p className="leading-tight text-muted-foreground">
              {starts
                ? `${formatTime(utcToLocal(startsAt).time)} não está livre. Escolha outro.`
                : "Conferindo o horário…"}
            </p>
          ) : (
            <BookingSummary start={start} today={today} />
          )}
        </div>
        <Button size="lg" disabled={!start} onClick={() => start && openRequest(start)}>
          Continuar
        </Button>
      </ActionBar>
    </>
  );
}

/** "amanhã, qua., 23/12" ou "sex., 25/12". */
function dayInText(date: string): string {
  const label = dayLabel(date);
  return label === "amanhã" ? `amanhã, ${formatDate(date)}` : label;
}

/** Dia sem horário nunca é o fim do caminho: mostra o que está livre mais perto. */
function NoStarts({
  durationMinutes,
  courtName,
  otherCourt,
  nextDate,
  isSearching,
  onChange,
}: {
  durationMinutes: Duration;
  /** Só quando a página tem mais de uma quadra. */
  courtName?: string;
  /** Outra quadra com horário no mesmo dia. */
  otherCourt?: { id: string; name: string };
  nextDate: string | null | undefined;
  isSearching: boolean;
  onChange: (change: Partial<BookingChoice>) => void;
}) {
  const length = durationMinutes === 60 ? "" : ` de ${formatMinutes(durationMinutes)}`;
  return (
    <div className="grid justify-items-center gap-3">
      <p>
        Nenhum horário livre{length} neste dia{courtName && ` na ${courtName}`}.
      </p>
      {otherCourt && (
        <Button
          variant="outline"
          className="h-auto min-h-11 max-w-full py-2 whitespace-normal text-foreground"
          onClick={() => onChange({ courtId: otherCourt.id })}
        >
          Ver {otherCourt.name}
        </Button>
      )}
      {/* O lugar do botão já fica guardado, para a tela não pular quando a busca termina. */}
      {(isSearching || nextDate) && (
        <Button
          variant="outline"
          className="text-foreground"
          loading={isSearching}
          onClick={() => nextDate && onChange({ date: nextDate })}
        >
          {nextDate ? `Ver ${dayInText(nextDate)}` : "Procurando outro dia…"}
        </Button>
      )}
      {nextDate === null && <p>Os próximos 7 dias também estão sem horário.</p>}
    </div>
  );
}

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
    <div className="grid justify-items-center gap-3">
      <p>Não deu para ver os horários. {messageOf(error)}</p>
      <Button variant="outline" className="text-foreground" loading={isLoading} onClick={onRetry}>
        {isLoading ? "Tentando…" : "Tentar de novo"}
      </Button>
    </div>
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
      <p className="text-lg text-balance text-muted-foreground">
        O endereço pode ter mudado. Peça o link de novo para a quadra.
      </p>
    </Problem>
  );
}

/** Mesmos lugares da página pronta. Também é o que aparece antes de o JavaScript chegar. */
function ArenaSkeleton() {
  const block = "animate-pulse rounded-lg bg-muted";
  return (
    <main role="status" aria-label="Carregando a página da quadra" className="flex-1 pt-5">
      <div className={`h-8 w-3/5 ${block}`} />
      <div className={`mt-2 h-5 w-4/5 ${block}`} />
      {[5, 5].map((count, row) => (
        <div key={row} className="mt-6">
          <div className={`mb-3 h-5 w-16 ${block}`} />
          <div className="flex gap-2 overflow-hidden">
            {Array.from({ length: count }, (_, i) => (
              <div key={i} className={`h-13 flex-1 ${block}`} />
            ))}
          </div>
        </div>
      ))}
      <div className={`mt-6 mb-3 h-5 w-20 ${block}`} />
      <div className="grid grid-cols-3 gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className={`h-13 ${block}`} />
        ))}
      </div>
    </main>
  );
}
