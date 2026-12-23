import * as z from "zod";
import { byToken, instant, personName, slug, token } from "./common";
import { endpoint } from "./endpoint";

/** Máximo de respostas em uma lista, contando quem não vai. */
export const MAX_ATTENDANCES = 100;

const player = z.strictObject({ name: z.string(), goalkeeper: z.boolean() });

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
  confirmed: z.array(player),
  /** Quem confirmou depois do limite, na mesma ordem. */
  waitlist: z.array(player),
  declinedCount: z.int(),
});

export const rachaInput = z.strictObject({ maxPlayers: z.int().min(2).max(60) });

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

/** `:token` é o do racha. */
export const getRacha = endpoint({
  method: "GET",
  path: "/api/public/rachas/:token",
  access: "public",
  params: byToken,
  response: racha,
});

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
  response: racha,
});

export type Racha = z.output<typeof racha>;
export type RachaInput = z.input<typeof rachaInput>;
export type AttendanceInput = z.input<typeof attendanceInput>;
