import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O service worker decide o que fica guardado no aparelho. Ele é testado aqui, ao
 * lado do Worker, porque a lista de rotas que ele ignora acompanha a da API.
 */
const source = readFileSync(
  join(import.meta.dirname, "../../web/public/sw.js"),
  "utf8",
);
const ORIGIN = "https://vaiterracha.test";

type Listener = (event: unknown) => void;
type Stored = Map<string, Response>;

let listeners: Record<string, Listener>;
let stores: Map<string, Stored>;
let network: ReturnType<typeof vi.fn<(request: { url: string }) => Promise<Response>>>;

const absolute = (request: string | { url: string }) =>
  new URL(typeof request === "string" ? request : request.url, ORIGIN).href;

beforeEach(() => {
  listeners = {};
  stores = new Map();
  network = vi.fn(async () => new Response("da rede"));

  const open = async (name: string) => {
    const store: Stored = stores.get(name) ?? new Map();
    stores.set(name, store);
    return {
      match: async (request: string | { url: string }) =>
        store.get(absolute(request))?.clone(),
      put: async (request: { url: string }, response: Response) => {
        store.set(absolute(request), response);
      },
    };
  };

  runInNewContext(source, {
    self: {
      location: { origin: ORIGIN },
      addEventListener: (type: string, listener: Listener) => {
        listeners[type] = listener;
      },
    },
    caches: { open },
    fetch: network,
    URL,
    Response,
  });
});

/** Dispara um `fetch` no service worker; `undefined` = ele não interceptou. */
async function request(path: string, mode = "cors") {
  const respondWith = vi.fn<(response: Promise<Response>) => void>();
  listeners.fetch?.({
    request: { method: "GET", url: ORIGIN + path, mode },
    respondWith,
  });
  const response = await respondWith.mock.calls[0]?.[0];
  return response?.text();
}

const storedUrls = () => [...stores.values()].flatMap((store) => [...store.keys()]);

describe("service worker", () => {
  it.each([
    "/api/health",
    "/api/public/arenas/arena-teste/foto.png",
    "/painel",
    "/painel/cadastro?passo=precos",
    "/q",
    "/q/arena-teste",
    "/q/arena-teste/logo.png",
    "/r/abc",
    "/reserva/abc",
    "/reserva/abc?aba=pix",
  ])("não intercepta nem guarda %s", async (path) => {
    expect(await request(path, "navigate")).toBeUndefined();
    expect(await request(path)).toBeUndefined();
    expect(network).not.toHaveBeenCalled();
    expect(storedUrls()).toEqual([]);
  });

  it.each(["/", "/quadras", "/regras"])(
    "continua cuidando da navegação em %s",
    async (path) => {
      expect(await request(path, "navigate")).toBe("da rede");
      expect(storedUrls()).toEqual([ORIGIN + path]);
    },
  );

  it("abre o sorteio e seus arquivos sem internet depois da primeira visita", async () => {
    await request("/", "navigate");
    await request("/_next/static/chunk.js");
    network.mockRejectedValue(new TypeError("offline"));

    expect(await request("/", "navigate")).toBe("da rede");
    expect(await request("/_next/static/chunk.js")).toBe("da rede");
  });
});
