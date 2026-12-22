import { createDb } from "@racha/db";
import type { Hono } from "hono";
import type { AppEnv } from "./env";
import { requireAccount, requireOwner } from "./middleware/auth";
import type { CurrentAccount } from "./middleware/auth";
import { limitOf, rateLimit } from "./middleware/rate-limit";
import { validateInput } from "./middleware/validate";
import type { Route, RouteInput } from "./route";

/**
 * Registra as rotas, todas com a mesma sequência: limite por aparelho (429), conta (401),
 * entrada (400), dono (404), código da rota e saída conferida pelo contrato.
 */
export function registerRoutes(
  app: Hono<AppEnv>,
  routes: readonly Route[],
  currentAccount: CurrentAccount,
): void {
  for (const { endpoint, handler } of routes) {
    app.on(
      endpoint.method,
      endpoint.path,
      rateLimit(limitOf(endpoint)),
      requireAccount(endpoint.access, currentAccount),
      validateInput(endpoint),
      requireOwner(endpoint.access),
      async (c) => {
        const input = {
          ...c.var.input,
          account: c.var.account,
          db: createDb(c.env.DB),
          now: Date.now(),
        } as RouteInput<typeof endpoint>;
        const output = await handler(input, c);
        // Campo a mais na resposta vira erro 500 aqui, em vez de vazar dado.
        return c.json(endpoint.response.parse(output) as object, endpoint.status ?? 200);
      },
    );
  }
}
