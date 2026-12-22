import type { Arena, Court } from "@racha/contracts";
import { pricePlanFromRules, priceRulesFromPlan } from "@racha/core";
import type { OpeningHours, PriceRule } from "@racha/core";
import { api } from "@/lib/api";

/*
 * Gravação do cadastro. Toda função pode ser repetida depois de uma falha, com os mesmos
 * dados, sem duplicar nada: a internet pode ter caído antes ou depois de o servidor gravar.
 */

export interface ArenaData {
  name: string;
  whatsapp: string;
  city: string;
  address: string | null;
}

export interface CourtData {
  /** `requestId` da criação: uma por quadra, guardada no rascunho. */
  key: string;
  /** Nulo: ainda não está no servidor. */
  id: string | null;
  name: string;
  openingHours: OpeningHours[];
}

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Só o que mudou em relação ao que está salvo. */
function changes<T extends object>(data: T, saved: { [Key in keyof T]: unknown }): Partial<T> {
  return Object.fromEntries(
    Object.entries(data).filter(([key, value]) => !isSame(value, saved[key as keyof T])),
  ) as Partial<T>;
}

export async function patchArena(
  arena: Arena,
  data: Partial<Pick<Arena, keyof ArenaData | "cancellationPolicy" | "minLeadMinutes" | "holdMinutes" | "pix">>,
): Promise<Arena> {
  const body = changes(data, arena);
  if (Object.keys(body).length === 0) return arena;
  return api("PATCH /api/arenas/:id", { params: { id: arena.id }, body });
}

/**
 * Cria a quadra. Se o envio anterior chegou e a resposta se perdeu, a API devolve a que já
 * existe, com os dados daquele envio; o que mudou desde então vai em seguida.
 */
export async function createArena(requestId: string, data: ArenaData): Promise<Arena> {
  const arena = await api("POST /api/arenas", { body: { requestId, ...data } });
  return patchArena(arena, data);
}

/**
 * Grava as quadras, uma por vez: a ordem em que são criadas é a ordem em que aparecem.
 * Apaga só o que a pessoa tirou da lista. Os preços acompanham o funcionamento novo, e a
 * quadra nova começa com os da primeira. `onSaved` recebe cada avanço, para o que já foi
 * gravado não se perder se o próximo falhar.
 */
export async function saveCourts(
  arena: Arena,
  { courts, removed }: { courts: CourtData[]; removed: string[] },
  onSaved: (arena: Arena, index?: number, court?: Court) => void,
): Promise<Arena> {
  let current = arena;
  const [first] = arena.courts;

  for (const id of removed) {
    if (!current.courts.some((court) => court.id === id)) continue;
    await api("DELETE /api/courts/:id", { params: { id } });
    current = { ...current, courts: current.courts.filter((court) => court.id !== id) };
    onSaved(current);
  }

  for (const [index, { key, id, name, openingHours }] of courts.entries()) {
    const known = current.courts.find((court) => court.id === id);
    const model = known ?? first;
    const plan = pricePlanFromRules(model?.openingHours ?? [], model?.priceRules ?? []);
    const data = { name, openingHours, priceRules: priceRulesFromPlan(openingHours, plan) };
    const court =
      known ??
      (await api("POST /api/arenas/:id/courts", {
        params: { id: arena.id },
        body: { requestId: key, ...data },
      }));
    const saved = await patchCourt(court, data);
    current = {
      ...current,
      courts: current.courts.some((other) => other.id === saved.id)
        ? current.courts.map((other) => (other.id === saved.id ? saved : other))
        : [...current.courts, saved],
    };
    onSaved(current, index, saved);
  }
  return current;
}

export async function savePrices(
  arena: Arena,
  prices: { id: string; priceRules: PriceRule[] }[],
): Promise<Arena> {
  const courts = await Promise.all(
    arena.courts.map((court) => {
      const change = prices.find(({ id }) => id === court.id);
      return change ? patchCourt(court, { priceRules: change.priceRules }) : court;
    }),
  );
  return { ...arena, courts };
}

async function patchCourt(
  court: Court,
  data: Partial<Pick<Court, "name" | "openingHours" | "priceRules">>,
): Promise<Court> {
  const saved = {
    ...court,
    openingHours: sorted(court.openingHours),
    priceRules: sorted(court.priceRules),
  };
  const body = changes(
    {
      ...data,
      ...(data.openingHours && { openingHours: sorted(data.openingHours) }),
      ...(data.priceRules && { priceRules: sorted(data.priceRules) }),
    },
    saved,
  );
  if (Object.keys(body).length === 0) return court;
  return api("PATCH /api/courts/:id", { params: { id: court.id }, body });
}

/** Na ordem em que a API devolve, para comparar com o que está salvo. */
const sorted = <R extends OpeningHours>(ranges: readonly R[]): R[] =>
  [...ranges]
    .sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start))
    .map((range) => ({ ...range }));
