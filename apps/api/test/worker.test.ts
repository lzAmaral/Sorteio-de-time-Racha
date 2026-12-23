import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { createDb } from "@racha/db";
import { arenas } from "@racha/db/schema";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import { API_CSP, SECURITY_HEADERS } from "../src/security-headers";
import { seedArena } from "./support/seed";
import { startWorker } from "./support/worker";
import type { TestWorker } from "./support/worker";

/**
 * Confere o roteamento entre arquivos estáticos e código. Por padrão usa um site mínimo,
 * para não depender do build do Next; `npm run test:build` repete tudo com o site gerado
 * em apps/web/out.
 */
const USE_BUILD = process.env.RACHA_SITE === "build";
const SITE = join(import.meta.dirname, USE_BUILD ? "../../web/out" : "fixtures/site");
let server: TestWorker;

beforeAll(async () => {
  server = await startWorker({ useBuild: USE_BUILD });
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

describe("prévia do link da quadra", () => {
  /** Quadra no banco; devolve o endereço dela. */
  async function arena(values: Partial<typeof arenas.$inferInsert> = {}) {
    const db = createDb(server.env.DB);
    const { arenaId } = await seedArena(db);
    await db
      .update(arenas)
      .set({ name: "Arena do Zé", city: "Recife", publishedAt: Date.now(), ...values })
      .where(eq(arenas.id, arenaId));
    return `/q/arena-${arenaId}`;
  }

  /** O que o WhatsApp lê: o título e o conteúdo de cada `meta`, sem executar nada. */
  const read = (html: string) => ({
    title: /<title>(.*?)<\/title>/.exec(html)?.[1],
    meta: (name: string) =>
      new RegExp(`<meta (?:name|property)="${name}" content="(.*?)"`).exec(html)?.[1],
  });

  it("mostra o nome e a cidade, e mais nada muda na página", async () => {
    const generic = await get("/q");
    const { status, headers, body } = await get(await arena());
    expect(status).toBe(200);
    // Etiqueta do arquivo genérico deixaria o nome antigo no aparelho.
    expect(headers.get("etag")).toBeNull();

    const { title, meta } = read(body);
    expect(title).toBe("Arena do Zé, Recife");
    expect(meta("og:title")).toBe(title);
    expect(meta("twitter:title")).toBe(title);
    expect(meta("og:description")).toBeTruthy();

    const original = read(generic.body);
    expect(body.replaceAll("Arena do Zé, Recife", "?").replaceAll(" />", "/>")).toBe(
      generic.body
        .replace(`<title>${original.title}</title>`, "<title>?</title>")
        .replaceAll(`title" content="${original.meta("og:title")}"`, 'title" content="?"'),
    );
  });

  it("nome com HTML sai como texto", async () => {
    const { body } = await get(await arena({ name: `"><script>a()</script>`, city: "R&B</title>" }));
    const { title, meta } = read(body);
    expect(title).toBe(`"&gt;&lt;script&gt;a()&lt;/script&gt;, R&amp;B&lt;/title&gt;`);
    expect(meta("og:title")).toBe(
      "&quot;&gt;&lt;script&gt;a()&lt;/script&gt;, R&amp;B&lt;/title&gt;",
    );
    expect(meta("twitter:title")).toBe(meta("og:title"));
  });

  it("adianta as consultas que a tela faz ao abrir", async () => {
    const path = await arena();
    const link = async (search = "") =>
      Array.from((await get(path + search)).headers.get("link")!.matchAll(/<(.*?)>/g), ([, url]) => url!);

    const urls = await link("?utm_source=whatsapp");
    expect(urls).toHaveLength(2);
    for (const url of urls) expect((await get(url)).status, url).toBe(200);
    // Com dia no endereço, a tela começa por outra consulta.
    expect(await link("?dia=2027-01-05")).toEqual(urls.slice(0, 1));
  });

  it("quadra fora do ar continua com o texto genérico", async () => {
    const { body } = await get(await arena({ publishedAt: null }));
    expect(body).toBe((await get("/q")).body);
  });

  it("o link da reserva não conta nada", async () => {
    expect((await get("/reserva/abc")).body).toBe((await get("/reserva")).body);
  });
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
      expect(headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    }
  });

  it("o endereço com token não passa inteiro para outro site", async () => {
    for (const path of ["/reserva/abc", "/r/abc", "/api/public/bookings/abc"]) {
      expect((await get(path)).headers.get("referrer-policy"), path).toBe(
        "strict-origin-when-cross-origin",
      );
    }
  });
});

describe("CSP", () => {
  const cspOf = (headers: { get(name: string): string | null }) => {
    const value = headers.get("content-security-policy")!;
    // Duas políticas somadas viram uma lista com vírgula, e a página só faria o que as duas deixam.
    expect(value).not.toContain(",");
    return new Map(
      value.split("; ").map((directive) => {
        const [name, ...sources] = directive.split(" ");
        return [name!, sources];
      }),
    );
  };

  /** Scripts que o navegador executaria a partir do HTML. */
  const inlineScripts = (html: string) =>
    [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
      .filter(([, attributes]) => !/src=|ld\+json/.test(attributes!))
      .map(([, , code]) => `'sha256-${createHash("sha256").update(code!).digest("base64")}'`);

  /** Todo HTML publicado, no endereço em que ele abre. */
  const PAGES = readdirSync(SITE, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".html"))
    .map((file) => `/${file.replace(/(^|\/)index\.html$|\.html$/, "$1")}`);

  it.each([...PAGES, "/q/arena-teste", "/r/abc", "/reserva/abc", "/nao-existe", "/q/a/b"])(
    "%s só executa os scripts do próprio build",
    async (path) => {
      for (const init of [undefined, NAVIGATION]) {
        const { type, headers, body } = await get(path, init);
        expect(type).toContain("text/html");
        const csp = cspOf(headers);
        const scripts = inlineScripts(body);
        expect(scripts.length).toBeGreaterThan(0);
        expect(csp.get("script-src")).toEqual(expect.arrayContaining(["'self'", ...scripts]));
        for (const source of csp.get("script-src")!) {
          expect(source).toMatch(/^'(self|sha256-[A-Za-z0-9+/]{43}=)'$/);
        }
        expect(csp.get("default-src")).toEqual(["'self'"]);
        expect(csp.get("object-src")).toEqual(["'none'"]);
        expect(csp.get("base-uri")).toEqual(["'none'"]);
      }
    },
  );

  it("cada página aceita só os scripts dela", async () => {
    const [court, booking] = [await get("/q/arena-teste"), await get("/reserva/abc")];
    const others = inlineScripts(booking.body).filter(
      (hash) => !inlineScripts(court.body).includes(hash),
    );
    expect(others.length).toBeGreaterThan(0);
    for (const hash of others) {
      expect(cspOf(court.headers).get("script-src")).not.toContain(hash);
    }
  });

  it("resposta da API não carrega nada", async () => {
    for (const path of ["/api/health", "/api/nada"]) {
      expect((await get(path)).headers.get("content-security-policy")).toBe(API_CSP);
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

  it("página que chega sem CSP continua abrindo, mas não dentro de outro site", async () => {
    const html = () => new Response("<!doctype html>", { headers: { "Content-Type": "text/html" } });
    const response = await app.request("/q/arena-teste", {}, { ASSETS: { fetch: async () => html() } });
    expect(response.headers.get("Content-Security-Policy")).toBe("frame-ancestors 'none'");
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
