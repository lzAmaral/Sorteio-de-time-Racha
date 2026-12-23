import * as contracts from "@racha/contracts";
import type { Account, Endpoint } from "@racha/contracts";
import { createDb, newId } from "@racha/db";
import type { Db } from "@racha/db";
import { bookings, purchases, recurringBookings } from "@racha/db/schema";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import app from "../src";
import { createApp, ROUTES } from "../src/app";
import { ApiError } from "../src/errors";
import { arenasRoutes } from "../src/modules/arenas";
import { bookingsRoutes } from "../src/modules/bookings";
import { occupyRecurringSlots } from "../src/modules/bookings/slots";
import { billingRoutes } from "../src/modules/billing";
import { eventsRoutes } from "../src/modules/events";
import { rachasRoutes } from "../src/modules/rachas";
import { registerRoutes } from "../src/register";
import { route } from "../src/route";
import { seedArena } from "./support/seed";
import type { Seed } from "./support/seed";
import { startWorker } from "./support/worker";
import type { TestWorker } from "./support/worker";

let server: TestWorker;
let db: Db;
let mine: Seed;
/** Um recurso de cada tipo, todos da arena `mine`. */
let owned: Record<contracts.OwnedResource, string>;

beforeAll(async () => {
  server = await startWorker();
  db = createDb(server.env.DB);
  mine = await seedArena(db);
  owned = await seedResources(mine);
}, 60_000);

afterAll(() => server.close());
afterEach(() => void vi.restoreAllMocks());

async function seedResources({ arenaId, courtId }: Seed) {
  const now = Date.now();
  await occupyRecurringSlots(
    db,
    {
      arenaId,
      courtId,
      requestId: crypto.randomUUID(),
      weekday: 3,
      time: "19:00",
      durationMinutes: 60,
      from: "2027-01-06",
      until: "2027-01-06",
      customerName: "Cliente",
      customerPhone: null,
      note: null,
    },
    [{ startsAt: Date.UTC(2027, 0, 6, 22), priceCents: 12_000 }],
    now,
  );
  const purchase = newId();
  await db.insert(purchases).values({
    id: purchase,
    arenaId,
    requestId: crypto.randomUUID(),
    plan: "mensal",
    months: 1,
    amountCents: 9_700,
    status: "pendente",
  });
  const first = async (table: typeof bookings | typeof recurringBookings) =>
    (await db.select({ id: table.id }).from(table).get())!.id;
  return {
    arena: arenaId,
    court: courtId,
    booking: await first(bookings),
    recurringBooking: await first(recurringBookings),
    purchase,
  };
}

const ENDPOINTS = ROUTES.map(({ endpoint }) => endpoint);
const name = ({ method, path }: Endpoint) => `${method} ${path}`;

/** Entrada válida de cada rota que exige corpo ou query. */
const week = [{ weekday: 1, start: "08:00", end: "23:00" }];
const customer = { customerName: "Cliente", customerPhone: "(11) 91234-5678" };
const slot = () => ({
  requestId: crypto.randomUUID(),
  courtId: mine.courtId,
  startsAt: Date.UTC(2027, 0, 7, 22),
  durationMinutes: 60,
  ...customer,
});
const INPUT: Record<string, () => { query?: string; body?: object }> = {
  "POST /api/arenas": () => ({
    body: {
      requestId: crypto.randomUUID(),
      name: "Arena",
      whatsapp: "11 98765-4321",
      city: "São Paulo",
    },
  }),
  "PATCH /api/arenas/:id": () => ({ body: { slug: "arena-nova" } }),
  "POST /api/arenas/:id/courts": () => ({
    body: { requestId: crypto.randomUUID(), name: "Society", openingHours: week, priceRules: [] },
  }),
  "PATCH /api/courts/:id": () => ({ body: { name: "Society" } }),
  "GET /api/public/arenas/:slug/availability": () => ({
    query: "?date=2027-01-06&durationMinutes=60",
  }),
  "POST /api/public/arenas/:slug/bookings": () => ({ body: slot() }),
  "GET /api/arenas/:id/bookings": () => ({ query: "?from=2027-01-04&until=2027-01-10" }),
  "POST /api/arenas/:id/bookings": () => ({ body: slot() }),
  "PATCH /api/bookings/:id": () => ({ body: { status: "confirmada" } }),
  "POST /api/arenas/:id/recurring-bookings": () => ({
    body: {
      requestId: crypto.randomUUID(),
      courtId: mine.courtId,
      weekday: 3,
      time: "19:00",
      durationMinutes: 60,
      from: "2027-01-06",
      until: "2027-06-30",
      customerName: "Racha da quarta",
    },
  }),
  "POST /api/public/bookings/:token/racha": () => ({ body: { maxPlayers: 14 } }),
  "PATCH /api/public/bookings/:token/racha": () => ({ body: { maxPlayers: 12 } }),
  "PUT /api/public/rachas/:token/attendance": () => ({
    body: { deviceId: crypto.randomUUID(), name: "Zé", going: true },
  }),
  "POST /api/billing/purchases": () => ({
    body: { requestId: crypto.randomUUID(), arenaId: mine.arenaId, plan: "mensal" },
  }),
  "POST /api/events": () => ({
    body: { requestId: crypto.randomUUID(), name: "oferta_vista", origin: "whatsapp" },
  }),
};

type Fetchable = Pick<ReturnType<typeof createApp>, "request">;

/** Chama a rota com entrada válida; `:id` é o recurso de `mine` que a rota protege. */
async function call(target: Fetchable, endpoint: Endpoint, input = INPUT[name(endpoint)]?.()) {
  const id = typeof endpoint.access === "object" ? owned[endpoint.access.ownerOf] : newId();
  const path = endpoint.path
    .replace(":id", id)
    .replace(":token", newId())
    .replace(":slug", "arena-teste");
  const response = await target.request(
    path + (input?.query ?? ""),
    {
      method: endpoint.method,
      ...(input?.body && {
        body: JSON.stringify(input.body),
        headers: { "Content-Type": "application/json" },
      }),
    },
    server.env,
  );
  return { status: response.status, headers: response.headers, body: await response.json() };
}

const as = (account: Account | null) => createApp({ currentAccount: async () => account });

const errorOf = (code: contracts.ErrorCode) => ({
  status: contracts.ERROR_STATUS[code],
  body: { error: { code, message: expect.any(String) } },
});

const isOpen = ({ access }: Endpoint) => access === "public" || access === "signed";
const pending = ENDPOINTS.filter(({ path }) => path !== "/api/health");
/** Módulos prontos: o comportamento deles é conferido no teste de cada um. */
const READY = new Set(
  [
    ...arenasRoutes,
    ...bookingsRoutes,
    ...rachasRoutes,
    ...billingRoutes,
    ...eventsRoutes,
  ].map(({ endpoint }) => endpoint),
);
/** As que ainda respondem 501. */
const unfinished = pending.filter((endpoint) => !READY.has(endpoint));
const open = unfinished.filter(isOpen);
const restricted = pending.filter((endpoint) => !isOpen(endpoint));
const withOwner = restricted.filter(({ access }) => typeof access === "object");

it("toda rota do contrato está registrada uma única vez", () => {
  const defined = Object.values<unknown>(contracts).filter(
    (value): value is Endpoint =>
      typeof value === "object" && value !== null && "path" in value && "access" in value,
  );
  expect(ENDPOINTS.map(name).sort()).toEqual(defined.map(name).sort());
  expect(new Set(ENDPOINTS.map(name)).size).toBe(ENDPOINTS.length);
});

describe("rotas ainda sem código", () => {
  it.each(open.map((endpoint) => [name(endpoint), endpoint] as const))(
    "%s responde 501",
    async (_name, endpoint) => {
      const { headers, ...result } = await call(app, endpoint);
      expect(result).toEqual(errorOf("not_implemented"));
      expect(headers.get("cache-control")).toBe("no-store");
      expect(headers.get("x-frame-options")).toBe("DENY");
    },
  );

  it("/api/auth/* responde 501 sem as variáveis do login", async () => {
    for (const method of ["GET", "POST"]) {
      const response = await app.request("/api/auth/get-session", { method }, server.env);
      expect(response.status).toBe(501);
      expect(await response.json()).toEqual(errorOf("not_implemented").body);
    }
  });

  it("as de dono respondem 501 para o próprio dono", async () => {
    for (const endpoint of unfinished.filter((endpoint) => !isOpen(endpoint))) {
      const { headers: _, ...result } = await call(as(mine.owner), endpoint);
      expect(result, name(endpoint)).toEqual(errorOf("not_implemented"));
    }
  });
});

describe("autorização", () => {
  it.each(restricted.map((endpoint) => [name(endpoint), endpoint] as const))(
    "%s nega quem não entrou na conta, antes de olhar a entrada",
    async (_name, endpoint) => {
      expect(await call(app, endpoint)).toMatchObject(errorOf("unauthenticated"));
      const invalid = endpoint.method === "GET" ? { query: "?x=1" } : { body: { x: 1 } };
      expect(await call(app, endpoint, invalid)).toMatchObject(errorOf("unauthenticated"));
    },
  );

  it("o dono de uma arena recebe 404 em tudo que é de outra", async () => {
    const intruder = as((await seedArena(db)).owner);
    expect(withOwner.length).toBeGreaterThan(10);
    for (const endpoint of withOwner) {
      expect(await call(intruder, endpoint), name(endpoint)).toMatchObject(errorOf("not_found"));
    }
  });

  it("recurso inexistente dá o mesmo 404", async () => {
    const response = await as(mine.owner).request(`/api/courts/${newId()}`, {
      method: "DELETE",
    }, server.env);
    expect(response.status).toBe(404);
  });

  it("rota com dono e sem ID quebra em vez de liberar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = as(mine.owner);
    const endpoint = contracts.endpoint({
      method: "GET",
      path: "/api/sem-id",
      access: { ownerOf: "arena" },
      response: contracts.id,
    });
    registerRoutes(broken, [route(endpoint, () => newId())], async () => mine.owner);
    expect((await broken.request("/api/sem-id", {}, server.env)).status).toBe(500);
  });
});

describe("validação", () => {
  const book = async (body: BodyInit, contentType = "application/json") => {
    const response = await app.request(
      "/api/public/arenas/arena-teste/bookings",
      { method: "POST", body, headers: { "Content-Type": contentType } },
      server.env,
    );
    return {
      status: response.status,
      body: (await response.json()) as contracts.ErrorResponse,
    };
  };

  it("aponta o campo e o motivo em português, sem repetir o valor", async () => {
    const { status, body } = await book(
      JSON.stringify({ ...slot(), customerPhone: "segredo-123" }),
    );
    expect(status).toBe(400);
    expect(body.error).toEqual({
      code: "invalid_input",
      message: "customerPhone: Faltam números. Exemplo: (81) 99876-5432",
    });
  });

  it.each([
    ["JSON quebrado", "{"],
    ["corpo vazio", ""],
    ["lista no lugar de objeto", "[]"],
    ["campo desconhecido", JSON.stringify({ nota: 5 })],
  ])("%s dá o erro padrão", async (_case, body) => {
    expect(await book(body)).toEqual(errorOf("invalid_input"));
  });

  it("query inválida dá o erro padrão", async () => {
    const response = await app.request(
      "/api/public/arenas/arena-teste/availability?date=hoje&durationMinutes=60",
      {},
      server.env,
    );
    expect({ status: response.status, body: await response.json() }).toEqual(
      errorOf("invalid_input"),
    );
  });

  it("ID, token ou slug fora do formato é 404", async () => {
    for (const path of ["bookings/1", "rachas/..%2F", "arenas/A"]) {
      const response = await app.request(`/api/public/${path}`, {}, server.env);
      expect(response.status, path).toBe(404);
    }
  });

  it("recusa corpo grande demais, com ou sem tamanho declarado", async () => {
    const huge = "x".repeat(65 * 1024);
    expect(await book(huge)).toEqual(errorOf("payload_too_large"));
    const stream = new Blob([huge]).stream();
    const response = await app.request(
      "/api/events",
      { method: "POST", body: stream, duplex: "half" } as RequestInit,
      server.env,
    );
    expect(response.status).toBe(413);
  });
});

describe("rota com código", () => {
  const endpoint = contracts.endpoint({
    ...contracts.getPublicArena,
    path: "/api/teste/:slug",
  });
  const page: contracts.PublicArena = {
    slug: "arena-teste",
    name: "Arena Teste",
    city: "São Paulo",
    address: null,
    cancellationPolicy: null,
    holdMinutes: 60,
    acceptingBookings: true,
    courts: [],
  };
  const request = async (handler: Parameters<typeof route<typeof endpoint>>[1]) => {
    const target = as(null);
    registerRoutes(target, [route(endpoint, handler)], async () => null);
    const response = await target.request("/api/teste/arena-teste", {}, server.env);
    return { status: response.status, body: await response.json() };
  };

  it("recebe a entrada validada e responde o que o contrato define", async () => {
    expect(await request(({ params }) => ({ ...page, slug: params.slug }))).toEqual({
      status: 200,
      body: page,
    });
  });

  it("não deixa sair campo que o contrato público não prevê", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const leak = { ...page, customerPhone: "+5511912345678" };
    expect(await request(() => leak)).toEqual(errorOf("internal_error"));
    expect(JSON.stringify(log.mock.calls.map(String))).not.toContain("912345678");
  });

  it("converte ApiError no erro padrão", async () => {
    expect(
      await request(() => {
        throw new ApiError("slot_taken");
      }),
    ).toEqual(errorOf("slot_taken"));
  });

  it("falha no banco vira 500 sem dado pessoal no log nem na resposta", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await request(async ({ db }) => {
      const [row] = await db.select().from(bookings).limit(1);
      await db.insert(bookings).values({ ...row!, customerName: "Fulano Secreto" });
      return page;
    });
    expect(result).toEqual(errorOf("internal_error"));
    const logged = log.mock.calls.flat().map(String).join(" ");
    expect(logged).toContain("UNIQUE constraint failed");
    expect(logged).not.toContain("Fulano Secreto");
  });
});
