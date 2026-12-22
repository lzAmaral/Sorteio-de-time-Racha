import { ERROR_STATUS } from "@racha/contracts";
import type { Arena, ArenaInput, Court, CourtInput, ErrorCode } from "@racha/contracts";
import { availableStarts, bookingPriceCents, canBook, localToUtc } from "@racha/core";
import type { Weekday } from "@racha/core";
import { createDb, newId } from "@racha/db";
import type { Db } from "@racha/db";
import { arenas, bookings, courts, entitlements, openingHours, priceRules } from "@racha/db/schema";
import { usageEvents } from "@racha/db/events";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import app from "../src";
import { findBookingPlace, findCourt, findPublishedArena } from "../src/modules/arenas";
import { occupySlots, releaseSlots } from "../src/modules/bookings/slots";
import { LOGIN_ENV, PUBLIC_URL, signIn } from "./support/login";
import { seedArena } from "./support/seed";
import type { Seed } from "./support/seed";
import { startWorker } from "./support/worker";
import type { TestWorker } from "./support/worker";

let server: TestWorker;
let db: Db;
let owner: Seed["owner"];
let cookie: string;

const DAY = 24 * 60 * 60_000;

beforeAll(async () => {
  server = await startWorker();
  db = createDb(server.env.DB);
}, 60_000);

afterAll(() => server.close());

beforeEach(async () => {
  ({ owner } = await seedArena(db));
  cookie = await signIn(db, owner.id);
});

/** Chama a API com a sessão do dono, como a tela. */
async function call<T = never>(method: string, path: string, body?: object, as = cookie) {
  const response = await app.request(
    PUBLIC_URL + path,
    {
      method,
      headers: {
        Cookie: as,
        Origin: PUBLIC_URL,
        ...(body && { "Content-Type": "application/json" }),
      },
      body: body && JSON.stringify(body),
    },
    { ...server.env, ...LOGIN_ENV },
  );
  return { status: response.status, body: (await response.json()) as T };
}

const errorOf = (code: ErrorCode, message: unknown = expect.any(String)) => ({
  status: ERROR_STATUS[code],
  body: { error: { code, message } },
});

const PIX = { key: "arena@example.com", receiverName: "Recebedor do Pix" };

const arenaInput = (data: Partial<ArenaInput> = {}): ArenaInput => ({
  requestId: crypto.randomUUID(),
  name: `Arena ${newId()}`,
  whatsapp: "(11) 98765-4321",
  city: "São Paulo",
  ...data,
});

/** Todo dia, das 18h à 01h, a R$ 120 por hora. */
const EVERY_NIGHT = ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).map((weekday) => ({
  weekday,
  start: "18:00",
  end: "01:00",
}));

const courtInput = (data: Partial<CourtInput> = {}): CourtInput => ({
  requestId: crypto.randomUUID(),
  name: "Quadra 1",
  openingHours: EVERY_NIGHT,
  priceRules: EVERY_NIGHT.map((range) => ({ ...range, centsPerHour: 12_000 })),
  ...data,
});

async function create(data?: Partial<ArenaInput>, as?: string) {
  const { status, body } = await call<Arena>("POST", "/api/arenas", arenaInput(data), as);
  expect(status, JSON.stringify(body)).toBe(201);
  return body;
}

async function addCourt(arenaId: string, data?: Partial<CourtInput>) {
  const { status, body } = await call<Court>(
    "POST",
    `/api/arenas/${arenaId}/courts`,
    courtInput(data),
  );
  expect(status, JSON.stringify(body)).toBe(201);
  return body;
}

const pay = (arenaId: string, endsAt = Date.now() + 30 * DAY) =>
  db.insert(entitlements).values({ arenaId, startsAt: endsAt - 30 * DAY, endsAt });

const publish = (arenaId: string) => call<Arena>("POST", `/api/arenas/${arenaId}/publish`);

/** Arena no ar, com uma quadra. */
async function published(data?: Partial<ArenaInput>) {
  const { id } = await create({ pix: PIX, ...data });
  const court = await addCourt(id);
  await pay(id);
  const { status, body } = await publish(id);
  expect(status, JSON.stringify(body)).toBe(200);
  return { arena: body, court };
}

async function book(court: Court, startsAt: number) {
  const result = await occupySlots(
    db,
    {
      arenaId: court.arenaId,
      courtId: court.id,
      startsAt,
      durationMinutes: 60,
      status: "confirmada",
      origin: "manual",
      customerName: "Cliente",
      customerPhone: null,
      note: null,
      priceCents: 12_000,
      expiresAt: null,
      requestId: crypto.randomUUID(),
    },
    Date.now(),
  );
  if (!result.ok) throw new Error(result.code);
  return result.booking;
}

/** Próxima hora cheia, para cair na grade. */
const hoursFromNow = (hours: number) => (Math.floor(Date.now() / 3_600_000) + hours) * 3_600_000;

describe("arena", () => {
  it("nasce com endereço, padrões e fora do ar, e aparece só na conta do dono", async () => {
    const created = await create({ name: `Society São João ${owner.id.slice(0, 5)}`, pix: PIX });
    expect(created).toEqual({
      id: expect.stringMatching(/^[0-9a-z]{25}$/),
      slug: `society-sao-joao-${owner.id.slice(0, 5)}`,
      name: `Society São João ${owner.id.slice(0, 5)}`,
      publishedAt: null,
      paidUntil: null,
      whatsapp: "+5511987654321",
      city: "São Paulo",
      address: null,
      pix: { ...PIX, keyType: "email" },
      cancellationPolicy: null,
      minLeadMinutes: 0,
      holdMinutes: 60,
      courts: [],
    });
    expect((await call("GET", `/api/arenas/${created.id}`)).body).toEqual(created);

    const mine = await call<{ arenas: Arena[] }>("GET", "/api/arenas");
    expect(mine.body.arenas).toHaveLength(2); // a do cenário e esta
    expect(mine.body.arenas[1]).toEqual({
      id: created.id,
      slug: created.slug,
      name: created.name,
      publishedAt: null,
      paidUntil: null,
    });
    const other = await signIn(db, (await seedArena(db)).owner.id);
    const theirs = await call<{ arenas: Arena[] }>("GET", "/api/arenas", undefined, other);
    expect(theirs.body.arenas.map(({ id }) => id)).not.toContain(created.id);
  });

  it("a mesma requestId devolve a mesma arena, mesmo em envios simultâneos", async () => {
    const input = arenaInput();
    const results = await Promise.all(
      Array.from({ length: 10 }, () => call<Arena>("POST", "/api/arenas", input)),
    );
    expect(new Set(results.map(({ status }) => status))).toEqual(new Set([201]));
    expect(new Set(results.map(({ body }) => body.id)).size).toBe(1);
    expect(await db.select().from(arenas).where(eq(arenas.name, input.name))).toHaveLength(1);
  });

  it("nomes iguais ao mesmo tempo recebem endereços diferentes", async () => {
    const name = `Arena ${newId().slice(0, 8)}`;
    const others = await Promise.all(
      Array.from({ length: 7 }, async () => signIn(db, (await seedArena(db)).owner.id)),
    );
    const created = await Promise.all([cookie, ...others].map((as) => create({ name }, as)));
    const slugs = created.map(({ slug }) => slug).sort();
    const base = name.toLowerCase().replace(" ", "-");
    expect(new Set(slugs).size).toBe(8);
    expect(slugs).toEqual(expect.arrayContaining([base, `${base}-2`, `${base}-3`]));
    expect(slugs.every((slug) => slug.startsWith(base))).toBe(true);
  });

  it("nome igual a um caminho do site não vira o endereço dele", async () => {
    expect((await create({ name: "Painel" })).slug).toMatch(/^painel-/);
    const { id } = await create();
    expect(await call("PATCH", `/api/arenas/${id}`, { slug: "api" })).toEqual(errorOf("slug_taken"));
  });

  it("altera só o que veio", async () => {
    const before = await create({ pix: PIX, address: "Rua 1", minLeadMinutes: 30 });
    const patch = { name: "Nome Novo", whatsapp: "11 91111-2222", address: null };
    const after = await call<Arena>("PATCH", `/api/arenas/${before.id}`, patch);
    const expected = { ...before, name: "Nome Novo", whatsapp: "+5511911112222", address: null };
    expect(after).toEqual({ status: 200, body: expected });

    const noPix = await call<Arena>("PATCH", `/api/arenas/${before.id}`, { pix: null });
    expect(noPix.body).toEqual({ ...expected, pix: null });
  });

  it("troca o endereço, menos por um que já tem dono", async () => {
    const [a, b] = [await create(), await create()];
    const rename = (id: string, slug: string) => call<Arena>("PATCH", `/api/arenas/${id}`, { slug });
    expect(await rename(a.id, b.slug)).toEqual(errorOf("slug_taken"));
    expect((await rename(a.id, a.slug)).status).toBe(200);

    const wanted = `novo-${newId().slice(0, 8)}`;
    const results = await Promise.all([rename(a.id, wanted), rename(b.id, wanted)]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await db.select().from(arenas).where(eq(arenas.slug, wanted))).toHaveLength(1);
  });
});

it("a conta para em 5 arenas, mesmo com 20 cadastros simultâneos", async () => {
  const inputs = Array.from({ length: 20 }, () => arenaInput());
  const results = await Promise.all(
    inputs.map((input) => call<Arena>("POST", "/api/arenas", input)),
  );
  // A conta já tem uma, do cenário.
  expect(results.filter(({ status }) => status === 201)).toHaveLength(4);
  expect(results.filter(({ status }) => status !== 201)).toEqual(
    Array(16).fill(errorOf("limit_reached", "Cada conta pode ter até 5 páginas de quadra.")),
  );
  // No limite, repetir um envio que deu certo ainda devolve a arena dele.
  const i = results.findIndex(({ status }) => status === 201);
  expect(await call("POST", "/api/arenas", inputs[i])).toEqual(results[i]);
});

describe("quadra", () => {
  it("guarda funcionamento e preços, e a tabela maior que o limite de parâmetros do D1", async () => {
    const { id } = await create();
    // 6 faixas de 4 horas por dia: o máximo que o contrato aceita.
    const full = Array.from({ length: 42 }, (_, i) => ({
      weekday: Math.floor(i / 6) as Weekday,
      start: `${String((i % 6) * 4).padStart(2, "0")}:00`,
      end: `${String(((i % 6) * 4 + 4) % 24).padStart(2, "0")}:00`,
    }));
    const prices = full.map((range, i) => ({ ...range, centsPerHour: 10_000 + i }));
    const court = await addCourt(id, { openingHours: full, priceRules: prices });
    expect(court).toEqual({
      id: expect.any(String),
      arenaId: id,
      name: "Quadra 1",
      openingHours: full,
      priceRules: prices,
    });
    expect((await call<Arena>("GET", `/api/arenas/${id}`)).body.courts).toEqual([court]);
  });

  it("entre 20 pedidos simultâneos, entram 5", async () => {
    const { id } = await create();
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        call("POST", `/api/arenas/${id}/courts`, courtInput({ name: `Quadra ${i}` })),
      ),
    );
    expect(results.filter(({ status }) => status === 201)).toHaveLength(5);
    expect(results.filter(({ status }) => status !== 201)).toEqual(
      Array(15).fill(errorOf("limit_reached", "Cada arena pode ter até 5 quadras.")),
    );
    const saved = await db.select().from(courts).where(eq(courts.arenaId, id));
    expect(saved).toHaveLength(5);
    // A recusada não deixou faixa solta para trás.
    const known = new Set((await db.select().from(courts)).map((court) => court.id));
    const ranges = [...(await db.select().from(openingHours)), ...(await db.select().from(priceRules))];
    expect(ranges.every(({ courtId }) => known.has(courtId))).toBe(true);
  });

  it("a mesma requestId devolve a mesma quadra, inclusive com a arena cheia", async () => {
    const { id } = await create();
    const input = courtInput();
    const send = () => call<Court>("POST", `/api/arenas/${id}/courts`, input);
    const results = await Promise.all(Array.from({ length: 10 }, send));
    expect(new Set(results.map(({ body }) => body.id)).size).toBe(1);
    for (let i = 2; i <= 5; i++) await addCourt(id, { name: `Quadra ${i}` });
    expect(await send()).toEqual(results[0]);
  });

  it("substitui cada tabela por inteiro e mantém a que não veio", async () => {
    const { id } = await create();
    const court = await addCourt(id);
    const monday = [{ weekday: 1 as const, start: "08:00", end: "12:00" }];
    const after = await call<Court>("PATCH", `/api/courts/${court.id}`, { openingHours: monday });
    expect(after).toEqual({ status: 200, body: { ...court, openingHours: monday } });

    const empty = await call<Court>("PATCH", `/api/courts/${court.id}`, { priceRules: [] });
    expect(empty.body).toEqual({ ...court, openingHours: monday, priceRules: [] });
    const renamed = await call<Court>("PATCH", `/api/courts/${court.id}`, { name: "Society" });
    expect(renamed.body).toEqual({ ...empty.body, name: "Society" });
  });

  it("duas alterações ao mesmo tempo não se misturam", async () => {
    const court = await addCourt((await create()).id);
    const tables = Array.from({ length: 10 }, (_, i) =>
      EVERY_NIGHT.slice(0, (i % 7) + 1).map((range) => ({
        ...range,
        start: `${10 + (i % 3)}:00`,
        centsPerHour: 1000 + i,
      })),
    );
    await Promise.all(
      tables.map((table) => call("PATCH", `/api/courts/${court.id}`, { priceRules: table })),
    );
    expect(tables).toContainEqual((await findCourt(db, court.arenaId, court.id))!.priceRules);
  });

  it("sem reserva futura, sai da lista e libera a vaga", async () => {
    const { id } = await create();
    const [first] = [await addCourt(id), await addCourt(id), await addCourt(id), await addCourt(id)];
    await addCourt(id);
    const past = await book(first!, hoursFromNow(-48));
    const cancelled = await book(first!, hoursFromNow(48));
    await releaseSlots(db, [cancelled.id], "cancelada", Date.now());

    const remove = () => call("DELETE", `/api/courts/${first!.id}`);
    expect(await remove()).toEqual({ status: 200, body: { id: first!.id } });
    expect(await remove()).toEqual(errorOf("not_found"));
    expect(await call("PATCH", `/api/courts/${first!.id}`, { name: "X" })).toEqual(errorOf("not_found"));
    expect((await call<Arena>("GET", `/api/arenas/${id}`)).body.courts).toHaveLength(4);
    await addCourt(id);

    // A reserva antiga continua abrindo, com o nome da quadra.
    expect(await findCourt(db, id, first!.id)).toBeUndefined();
    expect(await findBookingPlace(db, past.arenaId, past.courtId)).toMatchObject({
      courtName: "Quadra 1",
    });
  });

  it("com reserva futura ou em andamento, não é apagada", async () => {
    const { id } = await create();
    for (const hours of [0, 24 * 300]) {
      const court = await addCourt(id);
      await book(court, hoursFromNow(hours));
      expect(await call("DELETE", `/api/courts/${court.id}`)).toEqual(errorOf("court_in_use"));
      expect(await findCourt(db, id, court.id)).toEqual(court);
    }
  });
});

describe("publicar", () => {
  it("diz tudo o que falta antes de cobrar", async () => {
    const { id } = await create();
    const missing = (text: string) => errorOf("arena_incomplete", `Para publicar, falta: ${text}.`);
    expect(await publish(id)).toEqual(missing("uma quadra; a chave Pix que recebe o aluguel"));

    await addCourt(id, { name: "Society", openingHours: [] });
    const priced = [{ ...EVERY_NIGHT[0]!, centsPerHour: 12_000 }];
    const second = await addCourt(id, { name: "Areia", priceRules: priced });
    await call("PATCH", `/api/arenas/${id}`, { pix: PIX });
    expect(await publish(id)).toEqual(
      missing("horário de funcionamento de Society; preço em parte do horário de Areia"),
    );

    const { courts } = (await call<Arena>("GET", `/api/arenas/${id}`)).body;
    await call("DELETE", `/api/courts/${courts[0]!.id}`);
    await call("PATCH", `/api/courts/${second.id}`, { openingHours: [EVERY_NIGHT[0]] });
    expect(await publish(id)).toEqual(errorOf("subscription_required"));
  });

  it("exige mensalidade em dia, e não uma que já venceu", async () => {
    const { id } = await create({ pix: PIX });
    await addCourt(id);
    await pay(id, Date.now() - 1);
    expect(await publish(id)).toEqual(errorOf("subscription_required"));

    const paidUntil = Date.now() + 40 * DAY;
    await pay(id, paidUntil);
    const { status, body } = await publish(id);
    expect(status).toBe(200);
    expect(body).toMatchObject({ publishedAt: expect.any(Number), paidUntil });
  });

  it("de novo não muda nada, nem com a mensalidade vencida", async () => {
    const { arena } = await published();
    await db.delete(entitlements).where(eq(entitlements.arenaId, arena.id));
    expect(await publish(arena.id)).toEqual({ status: 200, body: { ...arena, paidUntil: null } });
  });
});

describe("métricas", () => {
  const eventsOf = async (arenaId: string) =>
    (await db.select().from(usageEvents).where(eq(usageEvents.arenaId, arenaId)))
      .map(({ name }) => name)
      .sort();

  it("conta cadastro e publicação uma vez, mesmo com envios repetidos", async () => {
    const input = arenaInput({ pix: PIX });
    const [first] = await Promise.all(
      Array.from({ length: 5 }, () => call<Arena>("POST", "/api/arenas", input)),
    );
    const { id } = first!.body;
    expect(await eventsOf(id)).toEqual(["quadra_criada"]);

    await addCourt(id);
    await pay(id);
    await Promise.all([publish(id), publish(id), publish(id)]);
    await publish(id);
    expect(await eventsOf(id)).toEqual(["pagina_publicada", "quadra_criada"]);
  });
});

describe("página pública", () => {
  const page = async (slug: string) => {
    const response = await app.request(`/api/public/arenas/${slug}`, {}, server.env);
    return { status: response.status, text: await response.text() };
  };

  it("mostra a quadra sem telefone, chave Pix nem dados do dono", async () => {
    const policy = "Cancele até 24h antes.\nDepois, sem devolução.";
    const { arena, court } = await published({ cancellationPolicy: policy, address: "Rua 1" });
    const { status, text } = await page(arena.slug);
    expect(status).toBe(200);
    expect(JSON.parse(text)).toEqual({
      slug: arena.slug,
      name: arena.name,
      city: "São Paulo",
      address: "Rua 1",
      cancellationPolicy: policy,
      holdMinutes: 60,
      acceptingBookings: true,
      courts: [{ id: court.id, name: "Quadra 1" }],
    });
    for (const secret of [
      "98765",
      PIX.key,
      PIX.receiverName,
      owner.id,
      owner.email,
      owner.name,
      arena.id,
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it("não publicada responde o mesmo 404 de uma que não existe, até para o dono", async () => {
    const { slug } = await create();
    const missing = await page("nao-existe-mesmo");
    expect(missing.status).toBe(404);
    expect(await page(slug)).toEqual(missing);
    expect(await call("GET", `/api/public/arenas/${slug}`)).toEqual(errorOf("not_found"));
  });

  it("com a mensalidade vencida, abre mas não aceita pedidos", async () => {
    const { arena } = await published();
    await db.delete(entitlements).where(eq(entitlements.arenaId, arena.id));
    await pay(arena.id, Date.now() - 1);
    const { status, text } = await page(arena.slug);
    expect(status).toBe(200);
    expect(JSON.parse(text)).toMatchObject({ acceptingBookings: false });
  });

  it("quadra apagada some da página", async () => {
    const { arena, court } = await published();
    await addCourt(arena.id, { name: "Quadra 2" });
    await call("DELETE", `/api/courts/${court.id}`);
    expect(JSON.parse((await page(arena.slug)).text).courts).toMatchObject([{ name: "Quadra 2" }]);
  });
});

describe("para os módulos de reserva e agenda", () => {
  it("a arena publicada traz as regras prontas para o core", async () => {
    const { arena, court } = await published({ minLeadMinutes: 60, holdMinutes: 30 });
    const found = (await findPublishedArena(db, arena.slug, Date.now()))!;
    expect(found).toMatchObject({ id: arena.id, minLeadMinutes: 60, holdMinutes: 30 });
    expect(JSON.stringify(found)).not.toMatch(/98765|example\.com|Recebedor/);

    const [rules] = found.courts;
    expect(rules).toEqual(court);
    const date = "2027-01-08"; // sexta
    const now = localToUtc({ date, time: "18:15" });
    const context = { ...rules!, minLeadMinutes: found.minLeadMinutes, busy: [], now };
    const starts = availableStarts({ ...context, date, durationMinutes: 120 });
    expect(starts.map(({ time }) => time)).toEqual([
      "19:30", "20:00", "20:30", "21:00", "21:30", "22:00", "22:30", "23:00",
    ]);
    const startsAt = starts[0]!.startsAt;
    expect(canBook({ ...context, startsAt, durationMinutes: 120 })).toEqual({ ok: true });
    expect(bookingPriceCents({ ...rules!, startsAt, durationMinutes: 120 })).toBe(24_000);
  });

  it("não acha arena fora do ar nem quadra de outra arena", async () => {
    const draft = await create();
    expect(await findPublishedArena(db, draft.slug, Date.now())).toBeUndefined();
    const { arena, court } = await published();
    expect(await findCourt(db, arena.id, court.id)).toEqual(court);
    expect(await findCourt(db, draft.id, court.id)).toBeUndefined();
    expect(await findBookingPlace(db, draft.id, court.id)).toBeUndefined();
  });

  it("o lugar da reserva traz contato e Pix", async () => {
    const { arena, court } = await published({ address: "Rua 1" });
    const booking = await book(court, hoursFromNow(24));
    expect(await findBookingPlace(db, booking.arenaId, booking.courtId)).toEqual({
      slug: arena.slug,
      name: arena.name,
      city: "São Paulo",
      address: "Rua 1",
      whatsapp: "+5511987654321",
      cancellationPolicy: null,
      pix: { ...PIX, keyType: "email" },
      courtName: "Quadra 1",
    });
    await db.delete(bookings).where(eq(bookings.id, booking.id));
  });
});

it("outra conta recebe 404 em tudo e não muda nada", async () => {
  const { arena, court } = await published();
  const intruder = await signIn(db, (await seedArena(db)).owner.id);
  const attempts: [string, string, object?][] = [
    ["GET", `/api/arenas/${arena.id}`],
    ["PATCH", `/api/arenas/${arena.id}`, { name: "Invadida" }],
    ["POST", `/api/arenas/${arena.id}/publish`],
    ["POST", `/api/arenas/${arena.id}/courts`, courtInput()],
    ["PATCH", `/api/courts/${court.id}`, { priceRules: [] }],
    ["DELETE", `/api/courts/${court.id}`],
  ];
  for (const [method, path, body] of attempts) {
    expect(await call(method, path, body, intruder), `${method} ${path}`).toEqual(
      errorOf("not_found"),
    );
  }
  expect((await call("GET", `/api/arenas/${arena.id}`)).body).toEqual(arena);
});
