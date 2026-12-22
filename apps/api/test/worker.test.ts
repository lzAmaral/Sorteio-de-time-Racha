import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import { SECURITY_HEADERS } from "../src/security-headers";
import { startWorker } from "./support/worker";
import type { TestWorker } from "./support/worker";

/**
 * Confere o roteamento entre arquivos estáticos e código. Por padrão usa um site mínimo,
 * para não depender do build do Next; `npm run test:build` repete tudo com o site gerado
 * em apps/web/out.
 */
let server: TestWorker;

beforeAll(async () => {
  server = await startWorker({ useBuild: process.env.RACHA_SITE === "build" });
}, 60_000);

afterAll(() => server.close());

/** O navegador manda este cabeçalho ao abrir uma página, e ele muda o roteamento. */
const NAVIGATION = { headers: { "Sec-Fetch-Mode": "navigate" } };

async function get(path: string, init?: { headers: Record<string, string> }) {
  const response = await server.fetch(path, { redirect: "manual", ...init });
  return {
    status: response.status,
    type: response.headers.get("content-type"),
    headers: response.headers,
    body: await response.text(),
  };
}

describe("API", () => {
  it("responde o health check com a versão no ar e sem cache", async () => {
    const { status, headers, body } = await get("/api/health");
    expect(status).toBe(200);
    expect(JSON.parse(body)).toEqual({
      status: "ok",
      version: expect.any(String),
    });
    expect(headers.get("cache-control")).toBe("no-store");
  });

  it.each([undefined, NAVIGATION])(
    "devolve 404 em JSON para rota desconhecida (%o)",
    async (init) => {
      const { status, type, body } = await get("/api/nada", init);
      expect(status).toBe(404);
      expect(type).toContain("application/json");
      expect(JSON.parse(body)).toEqual({
        error: { code: "not_found", message: "Rota não encontrada." },
      });
    },
  );
});

describe("páginas", () => {
  it.each([
    ["/q/arena-teste", "/q"],
    ["/q/arena-teste/", "/q"],
    ["/r/abc", "/r"],
    ["/reserva/abc?aba=pix", "/reserva"],
  ])("%s entrega a página %s sem redirecionar", async (path, page) => {
    const expected = await get(page);
    expect(expected.status).toBe(200);
    expect(expected.type).toContain("text/html");

    for (const init of [undefined, NAVIGATION]) {
      const { status, body } = await get(path, init);
      expect(status).toBe(200);
      expect(body).toBe(expected.body);
    }
  });

  it.each(["/nao-existe", "/q/arena-teste/nao-existe", "/_next/static/nao.js"])(
    "%s é 404 de verdade, não a home",
    async (path) => {
      const home = await get("/");
      expect(home.status).toBe(200);

      for (const init of [undefined, NAVIGATION]) {
        const { status, body } = await get(path, init);
        expect(status).toBe(404);
        expect(body).not.toBe(home.body);
      }
    },
  );
});

describe("cabeçalhos de segurança", () => {
  it.each([
    "/",
    "/sw.js",
    "/nao-existe",
    "/q/arena-teste",
    "/r/abc",
    "/reserva/abc",
    "/api/health",
    "/api/nada",
  ])("acompanham %s uma única vez", async (path) => {
    for (const init of [undefined, NAVIGATION]) {
      const { headers } = await get(path, init);
      for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
        expect(headers.get(name), name).toBe(value);
      }
    }
  });
});

it("declara o tipo da imagem de prévia, que o Next gera sem extensão", async () => {
  const { status, type } = await get("/opengraph-image");
  expect(status).toBe(200);
  expect(type).toBe("image/png");
});

describe("falha inesperada", () => {
  beforeAll(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
  afterAll(() => void vi.restoreAllMocks());

  const env = {
    ASSETS: { fetch: () => Promise.reject(new Error("assets fora")) },
  };

  it("responde 500 sem expor o erro e com os cabeçalhos", async () => {
    const response = await app.request("/q/arena-teste", {}, env);
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("assets fora");
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
  });

  it("na API, usa o formato único de erro", async () => {
    // Sem CF_VERSION_METADATA, o health check quebra.
    const response = await app.request("/api/health", {}, env);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: { code: "internal_error", message: expect.any(String) },
    });
  });
});
