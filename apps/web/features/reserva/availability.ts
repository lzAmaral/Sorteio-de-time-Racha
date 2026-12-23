import type { Availability, PUBLIC_WINDOW_DAYS } from "@racha/contracts";
import { addDays, utcToLocal } from "@racha/core";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import useSWR, { unstable_serialize, useSWRConfig } from "swr";
import type { Duration } from "@/features/quadra/arena-page";
import { api, isApiError } from "@/lib/api";

/** Até quantos dias à frente a API aceita pedido. O tipo garante que é o mesmo número. */
const WINDOW_DAYS: typeof PUBLIC_WINDOW_DAYS = 60;

/** Quantos dias procurar depois de um sem horário: uma semana passa por todos os dias. */
const SEARCH_DAYS = 7;

/** Insiste sozinho quando a internet falha; resposta que não vai mudar não se repete. */
export const RETRY = {
  shouldRetryOnError: (error: unknown) => !isApiError(error, "not_found", "invalid_input"),
  errorRetryCount: 3,
};

type DayKey = readonly ["horarios", slug: string, date: string, durationMinutes: Duration];

const loadDay = ([, slug, date, durationMinutes]: DayKey) =>
  api("GET /api/public/arenas/:slug/availability", {
    params: { slug },
    query: { date, durationMinutes },
  });

/** Horários livres de todas as quadras em um dia. Atualiza ao voltar para a aba. */
export const useDay = (slug: string, date: string | null, durationMinutes: Duration) =>
  useSWR<Availability, unknown, DayKey | null>(
    date === null ? null : ["horarios", slug, date, durationMinutes],
    loadDay,
    RETRY,
  );

/** Adianta um dia, ou devolve o que já veio. Ao abrir, a tela mostra na hora e confere de novo. */
function useDayAhead() {
  const { cache, mutate } = useSWRConfig();
  return useCallback(
    async (...key: DayKey) => {
      const known = cache.get(unstable_serialize(key))?.data as Availability | undefined;
      if (known) return known;
      const day = await loadDay(key);
      await mutate(key, day, { revalidate: false });
      return day;
    },
    [cache, mutate],
  );
}

/** Deixa pronto o dia seguinte ao que está na tela, que é o próximo toque mais comum. */
export function usePrefetchNextDay(slug: string, day: Availability | undefined) {
  const dayAhead = useDayAhead();
  const { date, durationMinutes } = day ?? {};
  useEffect(() => {
    if (!date || !durationMinutes) return;
    const next = addDays(date, 1);
    if (next > lastDay()) return;
    // Se falhar, o dia carrega ao ser escolhido.
    dayAhead("horarios", slug, next, durationMinutes).catch(() => {});
  }, [dayAhead, slug, date, durationMinutes]);
}

/**
 * O próximo dia com horário livre, ou nulo se a semana inteira está sem. Uma consulta por
 * dia, e só até achar: quase sempre é o dia seguinte. `courtId` nulo vale para qualquer quadra.
 */
export function useNextOpenDay(
  slug: string,
  from: string | null,
  durationMinutes: Duration,
  courtId: string | null,
) {
  const dayAhead = useDayAhead();
  return useSWR<string | null, unknown>(
    from && ["proximo-dia", slug, from, durationMinutes, courtId],
    async () => {
      for (let i = 1; i <= SEARCH_DAYS; i++) {
        const date = addDays(from!, i);
        if (date > lastDay()) break;
        const day = await dayAhead("horarios", slug, date, durationMinutes);
        if (hasStarts(day, courtId)) return date;
      }
      return null;
    },
    { ...RETRY, revalidateOnFocus: false, revalidateIfStale: false },
  );
}

export const hasStarts = (day: Availability, courtId: string | null = null) =>
  day.courts.some((court) => court.starts.length > 0 && (!courtId || court.courtId === courtId));

const localDate = (instant: number) => utcToLocal(instant).date;
const lastDay = () => addDays(localDate(Date.now()), WINDOW_DAYS);

/** Todos os dias em que dá para pedir, a partir de `first`. */
export function bookableDays(first: string): string[] {
  const days = [first];
  for (let day = addDays(first, 1); day <= lastDay(); day = addDays(day, 1)) days.push(day);
  return days;
}

const CLOCK_EVENTS = ["visibilitychange", "pageshow", "focus"];

function subscribeToClock(listener: () => void) {
  for (const name of CLOCK_EVENTS) window.addEventListener(name, listener);
  return () => {
    for (const name of CLOCK_EVENTS) window.removeEventListener(name, listener);
  };
}

/** Hoje na quadra. Acompanha a virada do dia quando a pessoa volta para a aba. */
export const useToday = () => useSyncExternalStore(subscribeToClock, () => localDate(Date.now()));

/** O dia da noite que ainda está em curso: até as 6h, é ontem. */
export const useOngoingNight = () =>
  useSyncExternalStore(subscribeToClock, () => localDate(Date.now() - 6 * 60 * 60_000));
