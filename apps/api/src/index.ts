import { Hono } from "hono";
import { SECURITY_HEADERS } from "./security-headers";

type Bindings = {
  /** Arquivos estáticos gerados pelo Next (`apps/web/out`). */
  ASSETS: Fetcher;
  CF_VERSION_METADATA: WorkerVersionMetadata;
};

/**
 * Páginas com parte dinâmica na URL (`/q/:slug`, `/r/:token`, `/reserva/:token`).
 * O export estático gera um HTML só para cada uma; o navegador lê o resto da URL.
 * Página nova aqui também entra em `run_worker_first` (wrangler.jsonc) e em
 * `NEVER_INTERCEPT` (apps/web/public/sw.js).
 */
const DYNAMIC_PAGES = ["/q", "/r", "/reserva"];

const app = new Hono<{ Bindings: Bindings }>({ strict: false });

const isApi = (path: string) => path.startsWith("/api/");

app.use(async (c, next) => {
  await next();
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    c.header(name, value);
  }
  if (isApi(c.req.path)) c.header("Cache-Control", "no-store");
});

app.get("/api/health", (c) =>
  c.json({ status: "ok", version: c.env.CF_VERSION_METADATA.id }),
);

for (const page of DYNAMIC_PAGES) {
  app.get(`${page}/:id`, (c) =>
    c.env.ASSETS.fetch(new Request(new URL(page, c.req.url), c.req.raw)),
  );
}

app.notFound((c) => {
  if (isApi(c.req.path)) {
    return c.json(
      { error: { code: "not_found", message: "Rota não encontrada." } },
      404,
    );
  }
  return c.env.ASSETS.fetch(c.req.raw);
});

app.onError((error, c) => {
  console.error(error);
  const message = "Algo deu errado. Tente de novo em instantes.";
  if (isApi(c.req.path)) {
    return c.json({ error: { code: "internal_error", message } }, 500);
  }
  return c.text(message, 500);
});

export default app;
