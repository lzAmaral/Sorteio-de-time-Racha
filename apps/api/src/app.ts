import { getHealth } from "@racha/contracts";
import { createDb } from "@racha/db";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { arenaPage } from "./arena-page";
import type { AppEnv } from "./env";
import { ApiError, errorJson, logFailure } from "./errors";
import type { CurrentAccount } from "./middleware/auth";
import { rateLimit } from "./middleware/rate-limit";
import { arenasRoutes } from "./modules/arenas";
import { billingRoutes, hasStuckPayment } from "./modules/billing";
import { bookingsRoutes } from "./modules/bookings";
import { eventsRoutes } from "./modules/events";
import { getCurrentAccount, handleAuth } from "./modules/identity";
import { rachasRoutes } from "./modules/rachas";
import { registerRoutes } from "./register";
import { route } from "./route";
import type { Route } from "./route";
import { API_CSP, FALLBACK_CSP, SECURITY_HEADERS } from "./security-headers";

/**
 * Páginas com parte dinâmica na URL (`/r/:token`, `/reserva/:token`). O export estático gera
 * um HTML só para cada uma; o navegador lê o resto da URL. `/q/:slug` é igual, mas ganha o
 * nome da quadra no caminho (`arenaPage`).
 * Página nova aqui também entra em `run_worker_first` (wrangler.jsonc) e em
 * `NEVER_INTERCEPT` (apps/web/public/sw.js).
 */
const DYNAMIC_PAGES = ["/r", "/reserva"];

/** O maior corpo legítimo (tabela de preços cheia) tem menos de 5 KB. */
const MAX_BODY_BYTES = 64 * 1024;

/** Todas as rotas do contrato. */
export const ROUTES: readonly Route[] = [
  route(getHealth, (_input, c) => ({
    status: "ok" as const,
    version: c.env.CF_VERSION_METADATA.id,
  })),
  ...arenasRoutes,
  ...bookingsRoutes,
  ...rachasRoutes,
  ...billingRoutes,
  ...eventsRoutes,
];

const isApi = (path: string) => path.startsWith("/api/");

/** `currentAccount` só é trocado nos testes, para simular quem entrou na conta. */
export function createApp({
  currentAccount = getCurrentAccount,
}: { currentAccount?: CurrentAccount } = {}) {
  const app = new Hono<AppEnv>({ strict: false });

  app.use(async (c, next) => {
    await next();
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      c.header(name, value);
    }
    if (isApi(c.req.path)) {
      c.header("Content-Security-Policy", API_CSP);
      c.header("Cache-Control", "no-store");
    } else if (!c.res.headers.has("Content-Security-Policy")) {
      // Página vem dos arquivos já com a CSP dela, com o hash de cada script.
      c.header("Content-Security-Policy", FALLBACK_CSP);
    }
  });

  app.use(
    "/api/*",
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: () => {
        throw new ApiError("payload_too_large");
      },
    }),
  );

  // Saber quem entrou acontece a cada tela, e não é tentativa de entrar.
  app.get("/api/auth/get-session", rateLimit("RATE_LIMIT_READ"), handleAuth);
  app.on(["GET", "POST"], "/api/auth/*", rateLimit("RATE_LIMIT_LOGIN"), handleAuth);
  registerRoutes(app, ROUTES, currentAccount);

  // Para o monitor externo (docs/operacao.md), e não para a tela: por isso fica fora do
  // contrato. Diz só se há algo parado. Banco fora do ar vira 500, que também avisa.
  app.get("/api/health/payments", rateLimit("RATE_LIMIT_READ"), async (c) =>
    (await hasStuckPayment(createDb(c.env.DB), Date.now()))
      ? c.json({ status: "problema" }, 503)
      : c.json({ status: "ok" }),
  );

  app.get("/q/:slug", arenaPage);
  for (const page of DYNAMIC_PAGES) {
    app.get(`${page}/:id`, (c) =>
      c.env.ASSETS.fetch(new Request(new URL(page, c.req.url), c.req.raw)),
    );
  }

  app.notFound((c) => {
    if (isApi(c.req.path)) {
      return errorJson(c, new ApiError("not_found", "Rota não encontrada."));
    }
    return c.env.ASSETS.fetch(c.req.raw);
  });

  app.onError((error, c) => {
    if (error instanceof ApiError) return errorJson(c, error);
    logFailure(error);
    const failure = new ApiError("internal_error");
    return isApi(c.req.path) ? errorJson(c, failure) : c.text(failure.message, 500);
  });

  return app;
}
