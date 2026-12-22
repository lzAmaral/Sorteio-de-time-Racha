import { checkOpeningHours, checkPixKey, checkPriceRules } from "@racha/core";
import type { PixKeyType, ScheduleCheck } from "@racha/core";
import * as z from "zod";
import {
  byId,
  bySlug,
  cents,
  id,
  instant,
  localTime,
  multilineText,
  notEmpty,
  phone,
  requestId,
  slug,
  storedPhone,
  text,
  weekday,
} from "./common";
import { endpoint } from "./endpoint";

/** Por conta. Quem tem mais fala com a gente. */
export const MAX_ARENAS = 5;

/** Por arena. */
export const MAX_COURTS = 5;

/** Faixas por semana: 6 por dia cobre qualquer tabela de preço real. */
const MAX_RANGES = 42;

// --- Quadra (court) ---

const weeklyRange = { weekday, start: localTime, end: localTime };

/** Converte a checagem do core em erro do schema, com a mesma mensagem. */
const checkedBy =
  <T>(check: (value: T) => ScheduleCheck) =>
  (value: T, context: z.RefinementCtx) => {
    const result = check(value);
    if (!result.ok) context.addIssue({ code: "custom", message: result.message });
  };

/** Funcionamento da semana, substituído por inteiro. Dia sem faixa está fechado. */
export const openingHours = z
  .array(z.strictObject(weeklyRange))
  .max(MAX_RANGES)
  .superRefine(checkedBy(checkOpeningHours));

/** R$ 4 mil: mesmo por 24 horas, a reserva mais longa, o total cabe em `cents`. */
const centsPerHour = cents.max(400_000, {
  error: "O valor por hora vai até R$ 4.000. Confira os zeros.",
});

/** Tabela de preços da semana, substituída por inteiro. */
export const priceRules = z
  .array(z.strictObject({ ...weeklyRange, centsPerHour }))
  .max(MAX_RANGES)
  .superRefine(checkedBy(checkPriceRules));

const courtFields = z.strictObject({ name: text(40), openingHours, priceRules });

export const courtInput = courtFields.extend({ requestId });
export const courtPatch = courtFields.partial().refine(...notEmpty);

export const court = courtFields.extend({ id, arenaId: id });

// --- Arena ---

const pixKeyType = z.enum({
  cpf: "cpf",
  cnpj: "cnpj",
  telefone: "telefone",
  email: "email",
  aleatoria: "aleatoria",
} satisfies { [Type in PixKeyType]: Type });

/** Chave Pix que recebe o aluguel. Sai no formato em que o banco a registra. */
export const pixInput = z
  .strictObject({
    key: z.string().max(100),
    /** Obrigatório quando a chave tem 11 números: pode ser CPF ou celular. */
    keyType: pixKeyType.optional(),
    receiverName: text(60),
  })
  .transform(({ key, keyType, receiverName }, context) => {
    const checked = checkPixKey(key, keyType);
    if (checked.ok) return { key: checked.key, keyType: checked.type, receiverName };
    context.addIssue({ code: "custom", path: ["key"], message: checked.message });
    return z.NEVER;
  });

const arenaFields = z.strictObject({
  name: text(60),
  /** Para onde o cliente manda a mensagem do pedido. */
  whatsapp: phone,
  /** Também vai no código Pix. */
  city: text(40),
  address: text(120).nullable(),
  /** Só é obrigatória para publicar. */
  pix: pixInput.nullable(),
  cancellationPolicy: multilineText(500).nullable(),
  /** Antecedência mínima do pedido online. */
  minLeadMinutes: z.int().min(0).max(7 * 24 * 60),
  /** Por quanto tempo um pedido sem confirmação segura o horário. */
  holdMinutes: z.int().min(10).max(24 * 60),
});

const optional = arenaFields.shape;

export const arenaInput = arenaFields.extend({
  requestId,
  address: optional.address.default(null),
  pix: optional.pix.default(null),
  cancellationPolicy: optional.cancellationPolicy.default(null),
  minLeadMinutes: optional.minLeadMinutes.default(0),
  holdMinutes: optional.holdMinutes.default(60),
});

export const arenaPatch = arenaFields.extend({ slug }).partial().refine(...notEmpty);

export const arenaSummary = z.strictObject({
  id,
  slug,
  name: z.string(),
  publishedAt: instant.nullable(),
  /** Fim do período pago. No passado, a página não aceita pedidos. */
  paidUntil: instant.nullable(),
});

/** A quadra como o dono vê. */
export const arena = arenaSummary.extend({
  whatsapp: storedPhone,
  city: z.string(),
  address: z.string().nullable(),
  pix: z
    .strictObject({ key: z.string(), keyType: pixKeyType, receiverName: z.string() })
    .nullable(),
  cancellationPolicy: z.string().nullable(),
  minLeadMinutes: z.int(),
  holdMinutes: z.int(),
  courts: z.array(court).max(MAX_COURTS),
});

/**
 * Página da quadra, aberta para qualquer um. Telefone e chave Pix ficam de fora (podem
 * ser pessoais): quem reserva recebe os dois em `bookingByLink`.
 */
export const publicArena = z.strictObject({
  slug,
  name: z.string(),
  city: z.string(),
  address: z.string().nullable(),
  cancellationPolicy: z.string().nullable(),
  holdMinutes: z.int(),
  /** Falso com a mensalidade vencida: a página abre, mas não recebe pedidos. */
  acceptingBookings: z.boolean(),
  courts: z.array(z.strictObject({ id, name: z.string() })).max(MAX_COURTS),
});

// --- Rotas ---

export const listArenas = endpoint({
  method: "GET",
  path: "/api/arenas",
  access: "account",
  response: z.strictObject({ arenas: z.array(arenaSummary) }),
});

/** O servidor escolhe o `slug` a partir do nome; depois dá para trocar. Erros: `limit_reached`. */
export const createArena = endpoint({
  method: "POST",
  path: "/api/arenas",
  access: "account",
  body: arenaInput,
  response: arena,
  status: 201,
});

export const getArena = endpoint({
  method: "GET",
  path: "/api/arenas/:id",
  access: { ownerOf: "arena" },
  params: byId,
  response: arena,
});

/** Erros próprios: `slug_taken`. */
export const updateArena = endpoint({
  method: "PATCH",
  path: "/api/arenas/:id",
  access: { ownerOf: "arena" },
  params: byId,
  body: arenaPatch,
  response: arena,
});

/** Publicar de novo não muda nada. Erros: `subscription_required`, `arena_incomplete`. */
export const publishArena = endpoint({
  method: "POST",
  path: "/api/arenas/:id/publish",
  access: { ownerOf: "arena" },
  params: byId,
  response: arena,
});

/** Erros próprios: `limit_reached`. */
export const createCourt = endpoint({
  method: "POST",
  path: "/api/arenas/:id/courts",
  access: { ownerOf: "arena" },
  params: byId,
  body: courtInput,
  response: court,
  status: 201,
});

export const updateCourt = endpoint({
  method: "PATCH",
  path: "/api/courts/:id",
  access: { ownerOf: "court" },
  params: byId,
  body: courtPatch,
  response: court,
});

/** Erros próprios: `court_in_use`. */
export const deleteCourt = endpoint({
  method: "DELETE",
  path: "/api/courts/:id",
  access: { ownerOf: "court" },
  params: byId,
  response: z.strictObject({ id }),
});

/** Quadra não publicada responde `not_found`. */
export const getPublicArena = endpoint({
  method: "GET",
  path: "/api/public/arenas/:slug",
  access: "public",
  params: bySlug,
  response: publicArena,
});

// --- Tipos: entrada é o que a tela envia; saída é o que ela recebe ---

export type ArenaInput = z.input<typeof arenaInput>;
export type ArenaPatch = z.input<typeof arenaPatch>;
export type ArenaSummary = z.output<typeof arenaSummary>;
export type Arena = z.output<typeof arena>;
export type PublicArena = z.output<typeof publicArena>;
export type CourtInput = z.input<typeof courtInput>;
export type CourtPatch = z.input<typeof courtPatch>;
export type Court = z.output<typeof court>;
