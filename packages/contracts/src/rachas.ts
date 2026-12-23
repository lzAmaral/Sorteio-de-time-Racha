import * as z from "zod";
import { byToken, id, instant, notEmpty, personName, slug, token } from "./common";
import { endpoint } from "./endpoint";

/** Máximo de respostas em uma lista. Quem não vai conta, mas cede o lugar a quem chega. */
export const MAX_ATTENDANCES = 100;

/** `id` é o da resposta. Serve para apontar um nome, e não para mudar a resposta de ninguém. */
const attendee = z.strictObject({ id, name: z.string(), goalkeeper: z.boolean() });

/** Lista de presença para quem tem o link do grupo. Não tem telefone nem nota. */
export const racha = z.strictObject({
  token,
  arena: z.strictObject({ slug, name: z.string() }),
  courtName: z.string(),
  startsAt: instant,
  endsAt: instant,
  /** A reserva caiu: a lista continua visível, com aviso. */
  cancelled: z.boolean(),
  maxPlayers: z.int(),
  /** Na ordem de confirmação. */
  confirmed: z.array(attendee),
  /** Quem confirmou depois do limite, na mesma ordem. */
  waitlist: z.array(attendee),
  declinedCount: z.int(),
});

const maxPlayers = z.int().min(2).max(60);

export const rachaInput = z.strictObject({ maxPlayers });

export const rachaPatch = z
  .strictObject({
    maxPlayers,
    /** Respostas a tirar. A que não está nesta lista é ignorada, sem erro. */
    removeIds: z.array(id).max(MAX_ATTENDANCES),
  })
  .partial()
  .refine(...notEmpty);

export const attendanceInput = z.strictObject({
  /**
   * `crypto.randomUUID()` guardado no aparelho. Identifica a resposta de cada um, então
   * trate como senha: nunca na URL nem em tela.
   */
  deviceId: z.uuid(),
  name: personName(40),
  goalkeeper: z.boolean().default(false),
  going: z.boolean(),
});

/**
 * `:token` é o da reserva. Uma lista por reserva: criar de novo devolve a existente. Erros
 * próprios: `invalid_transition`, se a reserva não está confirmada ou o jogo já acabou.
 */
export const createRacha = endpoint({
  method: "POST",
  path: "/api/public/bookings/:token/racha",
  access: "public",
  params: byToken,
  body: rachaInput,
  response: racha,
  status: 201,
});

/**
 * Só para quem reservou: `:token` é o da reserva, e o da lista dá 404. Quem sai pode responder
 * de novo, no fim da fila. Erros próprios: `invalid_transition`, se a reserva caiu ou o jogo já
 * acabou.
 */
export const updateRacha = endpoint({
  method: "PATCH",
  path: "/api/public/bookings/:token/racha",
  access: "public",
  params: byToken,
  body: rachaPatch,
  response: racha,
});

/** `:token` é o do racha. */
export const getRacha = endpoint({
  method: "GET",
  path: "/api/public/rachas/:token",
  access: "public",
  params: byToken,
  response: racha,
});

/** A lista já com a resposta, e qual é a de quem enviou. */
export const attendanceReceipt = z.strictObject({ attendanceId: id, racha });

/**
 * Uma resposta por aparelho: mandar de novo troca a anterior. Erros próprios:
 * `limit_reached` e `invalid_transition`, se a reserva caiu ou o jogo já acabou.
 */
export const putAttendance = endpoint({
  method: "PUT",
  path: "/api/public/rachas/:token/attendance",
  access: "public",
  params: byToken,
  body: attendanceInput,
  response: attendanceReceipt,
});

export type Racha = z.output<typeof racha>;
export type RachaInput = z.input<typeof rachaInput>;
export type RachaPatch = z.input<typeof rachaPatch>;
export type AttendanceInput = z.input<typeof attendanceInput>;
export type AttendanceReceipt = z.output<typeof attendanceReceipt>;
