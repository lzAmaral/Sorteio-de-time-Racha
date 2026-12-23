import * as contracts from "@racha/contracts";
import type { Endpoint, ErrorResponse } from "@racha/contracts";
import { createDb } from "@racha/db";
import { arenas } from "@racha/db/schema";
import { eq } from "drizzle-orm";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { experimental_readRawConfig } from "wrangler";
import app from "../src";
import { ROUTES } from "../src/app";
import type { Bindings, RateLimitName } from "../src/env";
import { limitOf, networkOf } from "../src/middleware/rate-limit";
import { LOGIN_ENV, PUBLIC_URL } from "./support/login";
import { seedArena } from "./support/seed";
import { startWorker } from "./support/worker";
import type { TestWorker } from "./support/worker";

const { rawConfig } = experimental_readRawConfig({
  config: join(import.meta.dirname, "../wrangler.jsonc"),
});
const CONFIGURED = Object.fromEntries(
  rawConfig.ratelimits!.map(({ name, simple }) => [name, simple.limit]),
) as Record<RateLimitName, number>;
const NAMES = Object.keys(CONFIGURED) as RateLimitName[];

/** Uma rota de cada limite, com entrada que não passa da validação nem grava nada. */
const EXAMPLES: Record<RateLimitName, [method: string, path: string]> = {
  RATE_LIMIT_READ: ["GET", "/api/public/arenas/arena-teste/availability"],
  RATE_LIMIT_WRITE: ["POST", "/api/arenas"],
  RATE_LIMIT_BULK: ["POST", "/api/arenas/0123456789abcdefghijklmno/recurring-bookings"],
  RATE_LIMIT_BOOKING: ["POST", "/api/public/arenas/arena-teste/bookings"],
  RATE_LIMIT_LOGIN: ["POST", "/api/auth/sign-in/social"],
  RATE_LIMIT_PURCHASE: ["POST", "/api/billing/purchases"],
  RATE_LIMIT_EVENT: ["POST", "/api/events"],
};

const IP = "203.0.113.7";

afterEach(() => void vi.restoreAllMocks());

describe("rede de quem chama", () => {
  it.each([
    ["203.0.113.7", "203.0.113.7"],
    ["::ffff:203.0.113.7", "203.0.113.7"],
    ["2804:14c:65:8a2f:1:2:3:4", "2804:14c:65:8a2f"],
    ["2804:14C:65:8A2F::1", "2804:14c:65:8a2f"],
    ["2804:014c:0065:8a2f:ffff:ffff:ffff:ffff", "2804:14c:65:8a2f"],
    ["2804:14c::1", "2804:14c:0:0"],
    ["2804::8a2f:1:2:3:4", "2804:0:0:8a2f"],
    ["::1", "0:0:0:0"],
  ])("%s → %s", (ip, network) => expect(networkOf(ip)).toBe(network));
});

describe("qual limite vale", () => {
  it("toda rota tem um, menos o webhook", () => {
    const without = ROUTES.map(({ endpoint }) => endpoint).filter((e) => limitOf(e) === null);
    expect(without).toEqual([contracts.receiveWebhook]);
  });

  it("os do contrato existem no wrangler.jsonc, por minuto e sem dividir a contagem", () => {
    const used = new Set(ROUTES.map(({ endpoint }) => limitOf(endpoint)).filter(Boolean));
    expect([...used, "RATE_LIMIT_LOGIN"].sort()).toEqual([...NAMES].sort());
    for (const { simple } of rawConfig.ratelimits!) expect(simple.period).toBe(60);
    const namespaces = rawConfig.ratelimits!.map(({ namespace_id }) => namespace_id);
    expect(new Set(namespaces).size).toBe(NAMES.length);
  });

  it("rota nova sem limite próprio usa o de leitura ou o de escrita", () => {
    const endpoint = (method: Endpoint["method"]) =>
      contracts.endpoint({ method, path: "/api/x", access: "public", response: contracts.id });
    expect(limitOf(endpoint("GET"))).toBe("RATE_LIMIT_READ");
    for (const method of ["POST", "PUT", "PATCH", "DELETE"] as const) {
      expect(limitOf(endpoint(method))).toBe("RATE_LIMIT_WRITE");
    }
  });
});

describe("com o limite respondendo", () => {
  /** Sem banco de propósito: quem é barrado não pode chegar até ele. */
  const envWith = (limit: (name: RateLimitName, key: string) => Promise<boolean>) =>
    ({
      ...LOGIN_ENV,
      ...Object.fromEntries(
        NAMES.map((name) => [
          name,
          { limit: async ({ key }: RateLimitOptions) => ({ success: await limit(name, key) }) },
        ]),
      ),
    }) as unknown as Bindings;

  const call = async (
    [method, path]: [string, string],
    env: Bindings,
    ip: string | null = IP,
  ) => {
    const response = await app.request(
      PUBLIC_URL + path,
      {
        method,
        headers: { Origin: PUBLIC_URL, ...(ip && { "CF-Connecting-IP": ip }) },
        ...(method !== "GET" && { body: "{}" }),
      },
      env,
    );
    return {
      status: response.status,
      retryAfter: response.headers.get("Retry-After"),
      body: (await response.json().catch(() => null)) as ErrorResponse | null,
    };
  };

  it.each(NAMES)("%s barra com 429, antes do banco, e diz quando voltar", async (name) => {
    const calls: string[][] = [];
    const env = envWith(async (...args) => {
      calls.push(args);
      return false;
    });
    expect(await call(EXAMPLES[name], env)).toEqual({
      status: 429,
      retryAfter: "60",
      body: { error: { code: "rate_limited", message: expect.stringContaining("Espere um minuto") } },
    });
    expect(calls).toEqual([[name, IP]]);
    if (name === "RATE_LIMIT_BOOKING") {
      const { body } = await call(EXAMPLES[name], env);
      expect(body!.error.message).toContain("WhatsApp");
    }
  });

  it("IPv6 conta pela rede, e não pelo endereço que o aparelho troca", async () => {
    const keys: string[] = [];
    const env = envWith(async (_name, key) => (keys.push(key), false));
    for (const ip of ["2804:14c:65:8a2f::1", "2804:14c:65:8a2f:9:9:9:9", "2804:14c:65:8a30::1"]) {
      await call(EXAMPLES.RATE_LIMIT_READ, env, ip);
    }
    expect(keys).toEqual(["2804:14c:65:8a2f", "2804:14c:65:8a2f", "2804:14c:65:8a30"]);
  });

  it("saber quem entrou conta como leitura, não como tentativa de entrar", async () => {
    const names: string[] = [];
    const env = envWith(async (name) => (names.push(name), false));
    await call(["GET", "/api/auth/get-session"], env);
    await call(["GET", "/api/auth/callback/google"], env);
    expect(names).toEqual(["RATE_LIMIT_READ", "RATE_LIMIT_LOGIN"]);
  });

  it("o webhook nunca é barrado", async () => {
    const limit = vi.fn(async () => false);
    const { status, body } = await call(["POST", "/api/billing/webhook"], envWith(limit));
    // Sem as variáveis da AbacatePay, a própria rota responde.
    expect({ status, code: body!.error.code }).toEqual({ status: 502, code: "payment_provider_error" });
    expect(limit).not.toHaveBeenCalled();
  });

  it("sem o recurso, falhando ou sem saber o IP, a API continua, e o IP não vai para o log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = envWith(async (_name, key) => Promise.reject(new Error(`falha em ${key}`)));
    // Entrada inválida: chegar ao 400 prova que passou pelo limite.
    expect((await call(EXAMPLES.RATE_LIMIT_EVENT, failing)).status).toBe(400);
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls.flat().join(" ")).not.toContain(IP);

    expect((await call(EXAMPLES.RATE_LIMIT_EVENT, LOGIN_ENV as unknown as Bindings)).status).toBe(400);
    const denying = envWith(async () => false);
    expect((await call(EXAMPLES.RATE_LIMIT_EVENT, denying, null)).status).toBe(400);
  });
});

describe("no Worker de verdade", () => {
  const PERIOD = 10_000;
  let server: TestWorker;

  beforeAll(async () => {
    server = await startWorker({ limitPeriod: 10 });
  }, 60_000);
  afterAll(() => server.close());

  /** O simulador recomeça a contagem a cada 10 segundos do relógio. */
  const nextWindow = () =>
    new Promise((resolve) => setTimeout(resolve, PERIOD - (Date.now() % PERIOD) + 50));

  const send = async (name: RateLimitName, ip: string) => {
    const [method, path] = EXAMPLES[name];
    const response = await server.fetch(path, {
      method,
      headers: { "CF-Connecting-IP": ip },
      ...(method !== "GET" && { body: "{}" }),
    });
    await response.arrayBuffer();
    return response.status;
  };
  const times = (count: number, name: RateLimitName, ip: string) =>
    Promise.all(Array.from({ length: count }, () => send(name, ip)));
  const blocked = (statuses: number[]) => statuses.filter((status) => status === 429).length;

  it("barra a rede que passou do limite, não as outras, e volta na janela seguinte", async () => {
    const [mobile, wifi] = ["2804:14c:65:8a2f", "2804:14c:65:8a30"];
    const limit = CONFIGURED.RATE_LIMIT_BOOKING;
    await nextWindow();

    expect(blocked(await times(limit + 5, "RATE_LIMIT_BOOKING", IP))).toBe(5);
    expect(await send("RATE_LIMIT_BOOKING", "203.0.113.8")).toBe(400);
    // Quem passou do limite de pedir ainda abre a página.
    expect(await send("RATE_LIMIT_READ", IP)).toBe(400);

    expect(blocked(await times(limit, "RATE_LIMIT_BOOKING", `${mobile}::1`))).toBe(0);
    expect(await send("RATE_LIMIT_BOOKING", `${mobile}:9:9:9:9`)).toBe(429);
    expect(await send("RATE_LIMIT_BOOKING", `${wifi}::1`)).toBe(400);

    await nextWindow();
    expect(await send("RATE_LIMIT_BOOKING", IP)).toBe(400);
    expect(await send("RATE_LIMIT_BOOKING", `${mobile}::1`)).toBe(400);
  }, 40_000);

  it("um grupo inteiro na mesma rede usa a página sem esbarrar no limite", async () => {
    // 30 pessoas no Wi-Fi da quadra, cada uma olhando 10 dias ou durações, e 5 pedindo.
    expect(blocked(await times(300, "RATE_LIMIT_READ", "203.0.113.20"))).toBe(0);
    expect(blocked(await times(5, "RATE_LIMIT_BOOKING", "203.0.113.20"))).toBe(0);
  }, 40_000);

  it("a página da quadra conta como leitura: passou do limite, abre sem o nome", async () => {
    const db = createDb(server.env.DB);
    const { arenaId } = await seedArena(db);
    await db.update(arenas).set({ publishedAt: Date.now() }).where(eq(arenas.id, arenaId));
    const open = async (ip: string) => {
      const response = await server.fetch(`/q/arena-${arenaId}`, { headers: { "CF-Connecting-IP": ip } });
      return { status: response.status, hasName: (await response.text()).includes("Arena Teste") };
    };
    await nextWindow();
    expect(await open(IP)).toEqual({ status: 200, hasName: true });
    await times(CONFIGURED.RATE_LIMIT_READ - 1, "RATE_LIMIT_READ", IP);
    expect(await open(IP)).toEqual({ status: 200, hasName: false });
    expect(await open("203.0.113.8")).toEqual({ status: 200, hasName: true });
  }, 40_000);
});
