import type { Account, Endpoint } from "@racha/contracts";
import type { Db } from "@racha/db";
import type { Context } from "hono";
import type * as z from "zod";
import type { AppEnv } from "./env";
import { ApiError } from "./errors";

type Parsed<Schema> = Schema extends z.ZodType ? z.output<Schema> : undefined;

/** O que a rota recebe, já validado e autorizado. */
export interface RouteInput<E extends Endpoint> {
  params: Parsed<E["params"]>;
  query: Parsed<E["query"]>;
  body: Parsed<E["body"]>;
  /** Conta de quem chamou; `undefined` em rota pública. */
  account: E["access"] extends "public" | "signed" ? undefined : Account;
  db: Db;
  /** Agora, em milissegundos UTC. Use este valor, e não `Date.now()`, em toda a rota. */
  now: number;
}

type Awaitable<T> = T | Promise<T>;

/** Devolve o corpo da resposta, que passa pelo schema do contrato antes de sair. */
export type Handler<E extends Endpoint> = (
  input: RouteInput<E>,
  c: Context<AppEnv>,
) => Awaitable<z.input<E["response"]>>;

export interface Route {
  endpoint: Endpoint;
  handler: Handler<Endpoint>;
}

/** Liga uma rota do contrato ao código dela. */
export function route<const E extends Endpoint>(endpoint: E, handler: Handler<E>): Route {
  // Seguro: `register` só chama o handler com a entrada validada por este `endpoint`.
  return { endpoint, handler: handler as unknown as Handler<Endpoint> };
}

/** Rota do contrato que ainda não tem código: responde 501. */
export const notImplemented = (): never => {
  throw new ApiError("not_implemented");
};
