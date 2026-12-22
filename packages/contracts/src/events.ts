import * as z from "zod";
import { requestId } from "./common";
import { endpoint } from "./endpoint";

/** Eventos que só o servidor registra: vindos de fora, qualquer um inflaria o funil. */
export const SERVER_EVENTS = [
  "quadra_criada",
  "pix_gerado",
  "mensalidade_paga",
  "pagina_publicada",
  "reserva_pedida",
  "reserva_confirmada",
] as const;

/** Eventos que a tela envia. */
export const CLIENT_EVENTS = ["oferta_vista"] as const;

export type UsageEventName =
  | (typeof SERVER_EVENTS)[number]
  | (typeof CLIENT_EVENTS)[number];

/** De onde veio a visita. Lista fechada: texto livre acabaria levando dado pessoal. */
export const VISIT_ORIGINS = [
  "whatsapp",
  "instagram",
  "google",
  "indicacao",
  "direto",
  "outro",
] as const;

export const usageEventInput = z.strictObject({
  requestId,
  name: z.enum(CLIENT_EVENTS),
  origin: z.enum(VISIT_ORIGINS),
});

export const sendEvent = endpoint({
  method: "POST",
  path: "/api/events",
  access: "public",
  body: usageEventInput,
  response: z.strictObject({ received: z.literal(true) }),
});

export type UsageEventInput = z.input<typeof usageEventInput>;
