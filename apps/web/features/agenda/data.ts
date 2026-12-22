import type { Agenda, Booking, BookingPatch } from "@racha/contracts";
import { addDays, utcToLocal } from "@racha/core";
import { useRef } from "react";
import useSWR, { mutate } from "swr";
import { api, isApiError } from "@/lib/api";

/*
 * A agenda vem em janelas de 7 dias contadas a partir de hoje: trocar de dia dentro da janela
 * não espera a rede, e a semana usa os mesmos dados. Cada janela traz a véspera, de onde vem
 * a madrugada do primeiro dia, e o dia seguinte, onde termina a noite do último.
 */

export const WINDOW_DAYS = 7;

/** De quanto em quanto tempo busca de novo com a tela aberta. */
const REFRESH_MS = 30_000;

interface LoadedAgenda extends Agenda {
  /** Primeiro dia da janela. */
  firstDay: string;
  loadedAt: number;
}

type Key = [kind: "agenda" | "agenda-dia", arenaId: string, firstDay: string, days: number];

const daysBetween = (from: string, until: string) =>
  Math.round((Date.parse(until) - Date.parse(from)) / 86_400_000);

/** Primeiro dia da janela em que `date` está. */
export const windowOf = (date: string, today: string) =>
  addDays(today, Math.floor(daysBetween(today, date) / WINDOW_DAYS) * WINDOW_DAYS);

async function load([, arenaId, firstDay, days]: Key): Promise<LoadedAgenda> {
  const agenda = await api("GET /api/arenas/:id/bookings", {
    params: { id: arenaId },
    query: { from: addDays(firstDay, -1), until: addDays(firstDay, days) },
  });
  return { ...agenda, firstDay, loadedAt: Date.now() };
}

/**
 * Reservas da janela e pedidos esperando resposta, que são os mesmos em qualquer janela.
 * Enquanto a janela nova carrega, `agenda` é a anterior e `isLoadingDays` fica verdadeiro.
 */
export function useAgenda(arenaId: string, firstDay: string) {
  const key: Key = ["agenda", arenaId, firstDay, WINDOW_DAYS];
  const { data, error, isValidating, mutate } = useSWR<LoadedAgenda, unknown>(key, load, {
    refreshInterval: REFRESH_MS,
    keepPreviousData: true,
    // Com erro, o SWR para de atualizar sozinho. Aqui ele continua tentando, no mesmo ritmo.
    onErrorRetry: (error, _key, _config, revalidate, options) => {
      if (!isApiError(error, "unauthenticated")) setTimeout(() => void revalidate(options), REFRESH_MS / 2);
    },
  });
  return {
    agenda: data,
    isLoadingDays: data !== undefined && data.firstDay !== firstDay,
    error,
    isLoading: isValidating,
    reload: () => void mutate(),
  };
}

/**
 * Uma reserva que pode estar fora da janela, como um pedido para daqui a um mês. Enquanto ele
 * espera resposta, vem na lista de pedidos; depois, só na agenda do dia dele. Devolve sempre
 * a última versão conhecida.
 */
export function useBooking(
  arenaId: string,
  { id, startsAt }: Pick<Booking, "id" | "startsAt">,
  agenda: Agenda | undefined,
): Booking | undefined {
  const here = findBooking(agenda, id);
  const day = utcToLocal(startsAt).date;
  const key: Key = ["agenda-dia", arenaId, day, 0];
  const { data } = useSWR<LoadedAgenda, unknown>(here ? null : key, load, {
    refreshInterval: REFRESH_MS,
  });
  const last = useRef<Booking | undefined>(undefined);
  const found = here ?? findBooking(data, id);
  if (found) last.current = found;
  return last.current?.id === id ? last.current : undefined;
}

/** Lê uma reserva fora da janela. Nenhuma rota devolve uma só: vem o dia dela. */
export const readBooking = async (arenaId: string, { id, startsAt }: Booking) =>
  findBooking(await load(["agenda-dia", arenaId, utcToLocal(startsAt).date, 0]), id);

const findBooking = (agenda: Agenda | undefined, id: string) =>
  agenda?.bookings.find((booking) => booking.id === id) ??
  agenda?.pending.find((booking) => booking.id === id);

const isAgendaKey = (key: unknown): key is Key =>
  Array.isArray(key) && (key[0] === "agenda" || key[0] === "agenda-dia");

/** Busca de novo tudo o que está na tela. */
export const refreshAgenda = () => mutate(isAgendaKey);

/** Põe na tela a reserva que a API acabou de devolver e confere o resto em seguida. */
export function showBooking(booking: Booking): void {
  const { date } = utcToLocal(booking.startsAt);
  void mutate<LoadedAgenda>(
    isAgendaKey,
    (current) => {
      if (!current) return current;
      const others = current.bookings.filter(({ id }) => id !== booking.id);
      const isHere =
        date >= addDays(current.firstDay, -1) && date <= addDays(current.firstDay, WINDOW_DAYS);
      return {
        ...current,
        bookings: isHere
          ? [...others, booking].sort((a, b) => a.startsAt - b.startsAt)
          : current.bookings,
        pending: current.pending.filter(
          ({ id }) => id !== booking.id || booking.status === "solicitada",
        ),
      };
    },
    { revalidate: true },
  );
}

/** Muda a reserva e atualiza a tela. Se o estado já era outro, a tela também se atualiza. */
export async function changeBooking(id: string, patch: BookingPatch): Promise<Booking> {
  try {
    const booking = await api("PATCH /api/bookings/:id", { params: { id }, body: patch });
    showBooking(booking);
    return booking;
  } catch (error) {
    if (isApiError(error, "request_expired", "invalid_transition", "not_found")) void refreshAgenda();
    throw error;
  }
}
