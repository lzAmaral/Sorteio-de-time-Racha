import type * as z from "zod";

/** O que pode ter dono. O dono é sempre a conta dona da quadra (`arenas.owner_id`). */
export type OwnedResource = "arena" | "court" | "booking" | "recurringBooking" | "purchase";

/**
 * Quem pode chamar a rota. A API aplica isto antes de executar qualquer código da rota.
 *
 * - `public`: qualquer um. Rota com `:token` é "quem tem o link".
 * - `signed`: outro sistema. A própria rota confere segredo e assinatura no corpo bruto.
 * - `account`: quem entrou na conta.
 * - `{ ownerOf }`: a conta dona do recurso em `:id` ou, sem `:id` na rota, da quadra em
 *   `arenaId` no corpo. Para os demais, responde 404.
 */
export type Access = "public" | "signed" | "account" | { ownerOf: OwnedResource };

/** Uma rota da API: a tela sabe o que mandar, e a API sabe o que validar e quem deixar. */
export interface Endpoint {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: `/api/${string}`;
  access: Access;
  params?: z.ZodType;
  query?: z.ZodType;
  body?: z.ZodType;
  response: z.ZodType;
  /** Status de sucesso. Padrão: 200. */
  status?: 200 | 201;
}

/** Só confere o formato e preserva os tipos exatos. */
export const endpoint = <const E extends Endpoint>(definition: E): E => definition;
