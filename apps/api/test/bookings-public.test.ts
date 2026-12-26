import { ERROR_STATUS, PUBLIC_WINDOW_DAYS } from "@racha/contracts";
import type {
  Availability,
  BookingByLink,
  ErrorCode,
  PublicBookingInput,
} from "@racha/contracts";
import { addDays, isPixCodeIntact, localToUtc, utcToLocal } from "@racha/core";
import type { Weekday } from "@racha/core";
import { createDb, newId } from "@racha/db";
import type { Db } from "@racha/db";
import {
  arenas,
  bookings,
  bookingSlots,
  entitlements,
  openingHours,
  priceRules,
  usageEvents,
} from "@racha/db/schema";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src";
import {
  confirmBooking,
  MAX_PENDING,
  occupySlots,
  releaseSlots,
} from "../src/modules/bookings/slots";
import { seedArena } from "./support/seed";
import { startWorker } from "./support/worker";
import type { TestWorker } from "./support/worker";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const TODAY = "2027-01-04";

/** Instante de uma data e hora de Brasília. */
const at = (date: string, time: string) => localToUtc({ date, time });
/** Segunda-feira, 9h. */
const NOW = at(TODAY, "09:00");
const SEVEN_PM = at(TODAY, "19:00");

let server: TestWorker;
let db: Db;

beforeAll(async () => {
  server = await startWorker();
  db = createDb(server.env.DB);
}, 60_000);

afterAll(() => server.close());

beforeEach(async () => {
  // Os testes usam o mesmo telefone e a mesma hora: sem limpar, um gastaria o limite do outro.
  await db.delete(bookings);
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// --- Cenário ---

type Range = { start: string; end: string };

/** A mesma faixa em todos os dias da semana. */
const everyDay = <R extends Range>(...ranges: R[]) =>
  ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).flatMap((weekday) =>
    ranges.map((range) => ({ weekday, ...range })),
  );

const NIGHT = { start: "18:00", end: "01:00" };

/** Arena no ar e paga. A quadra 1 abre das 18h à 1h; a quadra 2 fica fechada. */
async function openArena({
  hours = [NIGHT],
  prices = hours.map((range) => ({ ...range, centsPerHour: 12_000 })),
  paidUntil = NOW + 90 * 24 * HOUR,
  ...settings
}: {
  hours?: Range[];
  prices?: (Range & { centsPerHour: number })[];
  paidUntil?: number;
} & Partial<typeof arenas.$inferInsert> = {}) {
  const { arenaId, courtId, otherCourtId, owner } = await seedArena(db);
  const slug = `arena-${arenaId}`;
  await db.batch([
    db
      .update(arenas)
      .set({
        publishedAt: NOW,
        pixKey: "arena@example.com",
        pixKeyType: "email",
        pixReceiverName: "Recebedor do Pix",
        cancellationPolicy: "Avise até 2 horas antes.",
        ...settings,
      })
      .where(eq(arenas.id, arenaId)),
    db.insert(entitlements).values({ arenaId, startsAt: 0, endsAt: paidUntil }),
    ...everyDay(...hours).map((range) => db.insert(openingHours).values({ courtId, ...range })),
    ...everyDay(...prices).map((range) => db.insert(priceRules).values({ courtId, ...range })),
  ]);
  return { arenaId, courtId, otherCourtId, owner, slug };
}

type OpenArena = Awaited<ReturnType<typeof openArena>>;

async function call<T = never>(method: string, path: string, body?: object, DB = server.env.DB) {
  const response = await app.request(
    path,
    {
      method,
      ...(body && {
        body: JSON.stringify(body),
        headers: { "Content-Type": "application/json" },
      }),
    },
    { ...server.env, DB },
  );
  return { status: response.status, body: (await response.json()) as T };
}

const SECRET = { name: "Fulano Secreto", phone: "+5511912345678" };

const bookingInput = (
  { courtId }: Pick<OpenArena, "courtId">,
  data: Partial<PublicBookingInput> = {},
): PublicBookingInput => ({
  requestId: crypto.randomUUID(),
  courtId,
  startsAt: SEVEN_PM,
  durationMinutes: 60,
  customerName: SECRET.name,
  customerPhone: "(11) 91234-5678",
  ...data,
});

const request = (arena: OpenArena, data?: Partial<PublicBookingInput>) =>
  call<BookingByLink>(
    "POST",
    `/api/public/arenas/${arena.slug}/bookings`,
    bookingInput(arena, data),
  );

/** Pede e exige que tenha entrado. */
async function book(arena: OpenArena, data?: Partial<PublicBookingInput>) {
  const { status, body } = await request(arena, data);
  expect(status, JSON.stringify(body)).toBe(201);
  return body;
}

const open = (token: string) => call<BookingByLink>("GET", `/api/public/bookings/${token}`);
const cancel = (token: string) =>
  call<BookingByLink>("POST", `/api/public/bookings/${token}/cancel`);

const search = (arena: OpenArena, date = TODAY, durationMinutes = 60) =>
  call<Availability>(
    "GET",
    `/api/public/arenas/${arena.slug}/availability?date=${date}&durationMinutes=${durationMinutes}`,
  );

/** Horas livres da quadra 1, como "19:00". */
async function freeTimes(arena: OpenArena, date?: string, durationMinutes?: number) {
  const { status, body } = await search(arena, date, durationMinutes);
  expect(status, JSON.stringify(body)).toBe(200);
  return body.courts.find(({ courtId }) => courtId === arena.courtId)!.starts.map((s) => s.time);
}

const rowOf = async (token: string) =>
  (await db.select().from(bookings).where(eq(bookings.token, token)).get())!;

const rowsOf = ({ arenaId }: OpenArena) =>
  db.select().from(bookings).where(eq(bookings.arenaId, arenaId));

const slotsOf = ({ courtId }: OpenArena) =>
  db.select().from(bookingSlots).where(eq(bookingSlots.courtId, courtId));

const errorOf = (code: ErrorCode, message: unknown = expect.any(String)) => ({
  status: ERROR_STATUS[code],
  body: { error: { code, message } },
});

const NOT_FOUND = errorOf("not_found", "Não encontrado.");

// --- Horários livres ---

describe("horários livres", () => {
  it("traz os inícios de cada quadra com o preço, e quadra fechada vem vazia", async () => {
    const arena = await openArena({ hours: [{ start: "18:00", end: "20:00" }] });
    expect(await search(arena)).toEqual({
      status: 200,
      body: {
        date: TODAY,
        durationMinutes: 60,
        bookableFrom: NOW,
        courts: [
          {
            courtId: arena.courtId,
            open: [{ startsAt: at(TODAY, "18:00"), endsAt: at(TODAY, "20:00") }],
            starts: ["18:00", "18:30", "19:00"].map((time) => ({
              startsAt: at(TODAY, time),
              endsAt: at(TODAY, time) + HOUR,
              date: TODAY,
              time,
              priceCents: 12_000,
            })),
          },
          { courtId: arena.otherCourtId, open: [], starts: [] },
        ].sort((a, b) => a.courtId.localeCompare(b.courtId)),
      },
    });
  });

  it("não oferece o que está ocupado nem o que esbarra nele", async () => {
    const arena = await openArena({ hours: [{ start: "18:00", end: "22:00" }] });
    await book(arena);
    expect(await freeTimes(arena)).toEqual(["18:00", "20:00", "20:30", "21:00"]);
    expect(await freeTimes(arena, TODAY, 90)).toEqual(["20:00", "20:30"]);
  });

  it("reserva em uma quadra não tira horário da outra", async () => {
    const hours = { start: "18:00", end: "20:00" };
    const arena = await openArena({ hours: [hours] });
    const courtId = arena.otherCourtId;
    await db.insert(openingHours).values({ courtId, weekday: 1, ...hours });
    await db.insert(priceRules).values({ courtId, weekday: 1, ...hours, centsPerHour: 1_000 });
    await book(arena);
    expect(await freeTimes(arena)).toEqual(["18:00"]);
    expect(await freeTimes({ ...arena, courtId })).toEqual(["18:00", "18:30", "19:00"]);
  });

  it("soma as faixas de preço e pula horário sem preço, sem derrubar a consulta", async () => {
    const arena = await openArena({
      hours: [{ start: "16:00", end: "21:00" }],
      prices: [
        { start: "16:00", end: "18:00", centsPerHour: 8_000 },
        { start: "18:00", end: "19:30", centsPerHour: 12_000 },
      ],
    });
    const { body } = await search(arena);
    const { starts } = body.courts.find(({ courtId }) => courtId === arena.courtId)!;
    expect(starts.map(({ time, priceCents }) => [time, priceCents])).toEqual([
      ["16:00", 8_000],
      ["16:30", 8_000],
      ["17:00", 8_000],
      ["17:30", 10_000],
      ["18:00", 12_000],
      ["18:30", 12_000],
    ]);
  });

  it("respeita a antecedência mínima", async () => {
    const arena = await openArena({
      hours: [{ start: "18:00", end: "21:00" }],
      minLeadMinutes: 120,
    });
    vi.setSystemTime(at(TODAY, "17:00"));
    expect(await freeTimes(arena)).toEqual(["19:00", "19:30", "20:00"]);
    vi.setSystemTime(at(TODAY, "17:00") + 1);
    expect(await freeTimes(arena)).toEqual(["19:30", "20:00"]);
  });

  it("a madrugada pertence ao dia em que a quadra abriu, também depois da meia-noite", async () => {
    const arena = await openArena({ hours: [{ start: "22:00", end: "02:00" }] });
    const tomorrow = addDays(TODAY, 1);
    const { body } = await search(arena);
    const { starts } = body.courts.find(({ courtId }) => courtId === arena.courtId)!;
    expect(starts.map(({ date, time }) => `${date} ${time}`)).toEqual([
      `${TODAY} 22:00`,
      `${TODAY} 22:30`,
      `${TODAY} 23:00`,
      `${TODAY} 23:30`,
      `${tomorrow} 00:00`,
      `${tomorrow} 00:30`,
      `${tomorrow} 01:00`,
    ]);

    vi.setSystemTime(at(tomorrow, "00:20"));
    expect(await freeTimes(arena, TODAY)).toEqual(["00:30", "01:00"]);
    expect((await freeTimes(arena, tomorrow))[0]).toBe("22:00");
  });

  it("vê a reserva que atravessa a meia-noite, dos dois lados", async () => {
    const arena = await openArena({ hours: [{ start: "00:00", end: "00:00" }] });
    const tomorrow = addDays(TODAY, 1);
    await book(arena, { startsAt: at(TODAY, "23:00"), durationMinutes: 120 });
    expect((await freeTimes(arena, TODAY)).at(-1)).toBe("22:00");
    expect((await freeTimes(arena, tomorrow))[0]).toBe("01:00");
  });

  it("vê a ocupação do dia seguinte quando a noite emenda nele", async () => {
    const arena = await openArena({
      hours: [
        { start: "18:00", end: "02:00" },
        { start: "02:00", end: "06:00" },
      ],
    });
    await book(arena, { startsAt: at(addDays(TODAY, 1), "02:00") });
    expect((await freeTimes(arena, TODAY, 60)).at(-1)).toBe("01:00");
  });

  it(`vai até ${PUBLIC_WINDOW_DAYS} dias à frente, igual ao pedido`, async () => {
    const arena = await openArena();
    const last = addDays(TODAY, PUBLIC_WINDOW_DAYS);
    // A madrugada do último dia já cai no dia seguinte, fora da janela.
    const times = await freeTimes(arena, last);
    expect([times[0], times.at(-1)]).toEqual(["18:00", "23:30"]);
    expect(await freeTimes(arena, addDays(last, 1))).toEqual([]);

    await book(arena, { startsAt: at(last, "23:30") });
    const beyond = await request(arena, { startsAt: at(addDays(last, 1), "00:00") });
    expect(beyond).toEqual(
      errorOf("slot_unavailable", "Só dá para reservar com até 60 dias de antecedência."),
    );
  });

  it("dia que já passou ou data extrema vem vazio, sem erro", async () => {
    const arena = await openArena();
    for (const date of [addDays(TODAY, -1), addDays(TODAY, -2), "0001-01-01", "9999-12-31"]) {
      expect(await freeTimes(arena, date), date).toEqual([]);
    }
  });

  it("com a mensalidade vencida, responde sem oferecer nada", async () => {
    const arena = await openArena({ paidUntil: NOW });
    const { status, body } = await search(arena);
    expect(status).toBe(200);
    expect(body.courts.map(({ starts }) => starts)).toEqual([[], []]);
  });

  it("arena fora do ar responde o mesmo 404 de uma que não existe", async () => {
    const draft = await openArena({ publishedAt: null });
    expect(await search(draft)).toEqual(NOT_FOUND);
    expect(await search({ ...draft, slug: "nao-existe" })).toEqual(NOT_FOUND);
  });
});

// --- Pedido ---

describe("pedido de reserva", () => {
  it("segura o horário pelo prazo da arena e devolve o link", async () => {
    const arena = await openArena({ holdMinutes: 45 });
    const booking = await book(arena);
    expect(booking).toEqual({
      token: expect.stringMatching(/^[0-9a-z]{25}$/),
      status: "solicitada",
      arena: {
        slug: arena.slug,
        name: "Arena Teste",
        address: null,
        whatsapp: "+5511987654321",
        cancellationPolicy: "Avise até 2 horas antes.",
      },
      courtName: "Quadra 1",
      startsAt: SEVEN_PM,
      endsAt: SEVEN_PM + HOUR,
      priceCents: 12_000,
      expiresAt: NOW + 45 * MINUTE,
      paid: false,
      pix: { code: expect.any(String), receiverName: "Recebedor do Pix" },
      rachaToken: null,
    });
    expect(await rowOf(booking.token)).toMatchObject({
      arenaId: arena.arenaId,
      courtId: arena.courtId,
      status: "solicitada",
      origin: "online",
      customerName: SECRET.name,
      customerPhone: SECRET.phone,
      priceCents: 12_000,
    });
    expect(await open(booking.token)).toEqual({ status: 200, body: booking });
  });

  it("entre 20 pedidos simultâneos por HTTP, um entra e os outros recebem 409", async () => {
    vi.useRealTimers();
    const arena = await openArena({ paidUntil: Date.now() + 90 * 24 * HOUR });
    const startsAt = at(addDays(utcToLocal(Date.now()).date, 2), "19:00");
    const responses = await Promise.all(
      Array.from({ length: 20 }, async (_, i) => {
        const response = await server.fetch(`/api/public/arenas/${arena.slug}/bookings`, {
          method: "POST",
          // Cada pedido de um aparelho, para o limite por aparelho não entrar na disputa.
          headers: { "Content-Type": "application/json", "CF-Connecting-IP": `10.0.0.${i}` },
          body: JSON.stringify(bookingInput(arena, { startsAt })),
        });
        return { status: response.status, body: await response.json() };
      }),
    );
    expect(responses.filter(({ status }) => status === 201)).toHaveLength(1);
    expect(responses.filter(({ status }) => status !== 201)).toEqual(
      Array(19).fill(errorOf("slot_taken")),
    );
    expect(await rowsOf(arena)).toHaveLength(1);
    expect(await slotsOf(arena)).toHaveLength(2);
  });

  it("aceita tudo o que a consulta ofereceu, pelo mesmo preço", async () => {
    const arena = await openArena({
      prices: [
        { start: "18:00", end: "20:30", centsPerHour: 9_990 },
        { start: "20:30", end: "01:00", centsPerHour: 14_550 },
      ],
    });
    const { body } = await search(arena, TODAY, 90);
    const { starts } = body.courts.find(({ courtId }) => courtId === arena.courtId)!;
    expect(starts).toHaveLength(12);
    for (const { startsAt, endsAt, priceCents } of starts) {
      const booking = await book(arena, { startsAt, durationMinutes: 90 });
      expect(booking).toMatchObject({ startsAt, endsAt, priceCents });
      await cancel(booking.token);
    }
  });

  it("recusa o que a quadra não permite, sem gravar nada", async () => {
    const arena = await openArena({
      minLeadMinutes: 60,
      prices: [{ start: "18:00", end: "23:00", centsPerHour: 12_000 }],
    });
    const refused = async (data: Partial<PublicBookingInput>, message: string) =>
      expect(await request(arena, data)).toEqual(errorOf("slot_unavailable", message));

    await refused({ startsAt: at(TODAY, "08:00") }, "Esse horário já passou.");
    await refused(
      { startsAt: at(TODAY, "09:30") },
      "Esse horário está muito em cima da hora para reservar.",
    );
    const closed = "A quadra não funciona durante todo esse horário.";
    await refused({ startsAt: at(TODAY, "17:30") }, closed);
    await refused({ startsAt: at(addDays(TODAY, 1), "00:30") }, closed);
    await refused({ courtId: arena.otherCourtId }, closed);
    await refused({ startsAt: at(TODAY, "22:30") }, "Esse horário não está disponível.");
    expect(await rowsOf(arena)).toEqual([]);
  });

  it("recusa entrada fora do contrato, inclusive preço vindo do cliente", async () => {
    const arena = await openArena();
    const invalid: object[] = [
      { priceCents: 1 },
      { status: "confirmada" },
      { expiresAt: null },
      { startsAt: SEVEN_PM + 15 * MINUTE },
      { durationMinutes: 30 },
      { durationMinutes: 240 },
      { customerPhone: "123" },
      { customerName: " " },
    ];
    for (const data of invalid) {
      expect(await request(arena, data), JSON.stringify(data)).toEqual(errorOf("invalid_input"));
    }
    expect(await rowsOf(arena)).toEqual([]);
  });

  it("quadra de outra arena ou inexistente é 404, sem gravar nada", async () => {
    const [arena, other] = [await openArena(), await openArena()];
    expect(await request(arena, { courtId: other.courtId })).toEqual(NOT_FOUND);
    expect(await request(arena, { courtId: newId() })).toEqual(NOT_FOUND);
    expect([...(await rowsOf(arena)), ...(await rowsOf(other))]).toEqual([]);
  });

  it("arena fora do ar é 404, e com a mensalidade vencida não recebe pedidos", async () => {
    const draft = await openArena({ publishedAt: null });
    expect(await request(draft)).toEqual(NOT_FOUND);
    const overdue = await openArena({ paidUntil: NOW });
    expect(await request(overdue)).toEqual(errorOf("bookings_paused"));
    expect([...(await rowsOf(draft)), ...(await rowsOf(overdue))]).toEqual([]);
  });

  it("perto do jogo, o prazo acaba no início dele", async () => {
    const arena = await openArena({ holdMinutes: 60 });
    vi.setSystemTime(at(TODAY, "18:50"));
    const booking = await book(arena);
    expect(booking.expiresAt).toBe(SEVEN_PM);

    vi.setSystemTime(SEVEN_PM - 1);
    expect((await open(booking.token)).body.status).toBe("solicitada");
    vi.setSystemTime(SEVEN_PM);
    expect((await open(booking.token)).body.status).toBe("expirada");
    expect(await confirmBooking(db, (await rowOf(booking.token)).id, SEVEN_PM)).toEqual({
      ok: false,
      code: "request_expired",
    });
  });
});

describe("limite de pedidos sem resposta", () => {
  const nightOf = (day: number) => ({ startsAt: at(addDays(TODAY, day), "19:00") });
  const pending = (arena: OpenArena, day: number, customerPhone?: string) =>
    request(arena, { ...nightOf(day), ...(customerPhone && { customerPhone }) });

  it("quem organiza dois rachas por semana pede duas semanas de uma vez", async () => {
    const arena = await openArena();
    for (const day of [1, 3, 8, 10]) expect((await pending(arena, day)).status).toBe(201);
  });

  it("o telefone no limite recebe 429 com o que fazer, digitado de qualquer jeito", async () => {
    const arena = await openArena();
    const first = await book(arena, nightOf(1));
    for (const day of [2, 3, 4]) await book(arena, nightOf(day));
    const refused = errorOf("too_many_pending", expect.stringMatching(/^Esse telefone.*WhatsApp/));
    expect(refused.status).toBe(429);
    for (const phone of ["(11) 91234-5678", "+55 11 91234 5678", "11912345678"]) {
      expect(await pending(arena, 5, phone)).toEqual(refused);
    }
    expect((await pending(arena, 5, "11 91234-5679")).status).toBe(201);
    expect(await rowsOf(arena)).toHaveLength(5);

    // Cancelar um pelo link abre a vaga.
    await cancel(first.token);
    expect((await pending(arena, 6)).status).toBe(201);
  });

  it("não conta quantos pedidos o telefone tem, nem onde", async () => {
    const [arena, other] = [await openArena(), await openArena()];
    for (const day of [1, 2, 3, 4]) await book(arena, nightOf(day));
    for (const day of [1, 2]) await book(other, nightOf(day));
    const here = await pending(arena, 5);
    expect(await pending(other, 5)).toEqual(here);
    expect(JSON.stringify(here.body)).not.toMatch(/\d/);
  });

  it("a quadra no limite manda para o WhatsApp, e volta quando os pedidos vencem", async () => {
    const arena = await openArena({ holdMinutes: 60 });
    const phoneOf = (i: number) => `11 9${String(i).padStart(8, "0")}`;
    for (let i = 0; i < MAX_PENDING.arena; i++) {
      expect((await pending(arena, i + 1, phoneOf(i))).status).toBe(201);
    }
    expect(await pending(arena, 50, phoneOf(99))).toEqual(
      errorOf("too_many_pending", expect.stringMatching(/^Essa quadra.*WhatsApp/)),
    );
    vi.setSystemTime(NOW + HOUR);
    expect((await pending(arena, 50, phoneOf(99))).status).toBe(201);
  });

  it("não aparece em quem repete o envio por causa da rede", async () => {
    const arena = await openArena();
    const inputs = [1, 2, 3, 4].map((day) => ({ requestId: crypto.randomUUID(), ...nightOf(day) }));
    const first = [];
    for (const input of inputs) first.push(await book(arena, input));
    for (const [i, input] of inputs.entries()) expect(await book(arena, input)).toEqual(first[i]);
  });
});

describe("envio repetido", () => {
  const eventsOf = async ({ arenaId }: OpenArena) =>
    (await db.select().from(usageEvents).where(eq(usageEvents.arenaId, arenaId))).map(
      ({ name }) => name,
    );

  it("devolve a mesma reserva e conta uma vez no funil", async () => {
    const arena = await openArena();
    const input = { requestId: crypto.randomUUID() };
    const responses = await Promise.all(Array.from({ length: 5 }, () => request(arena, input)));
    responses.push(await request(arena, input));
    expect(responses).toEqual(Array(6).fill({ status: 201, body: responses[0]!.body }));
    expect(await rowsOf(arena)).toHaveLength(1);
    expect(await eventsOf(arena)).toEqual(["reserva_pedida"]);
  });

  it("devolve a mesma reserva mesmo que a regra já recusasse um pedido novo", async () => {
    const arena = await openArena({ minLeadMinutes: 60, holdMinutes: 240 });
    vi.setSystemTime(at(TODAY, "18:00"));
    const input = { requestId: crypto.randomUUID() };
    const booking = await book(arena, input);

    vi.setSystemTime(at(TODAY, "18:05"));
    expect(await request(arena)).toEqual(errorOf("slot_unavailable"));
    expect(await request(arena, input)).toEqual({ status: 201, body: booking });

    await db.update(entitlements).set({ endsAt: 1 }).where(eq(entitlements.arenaId, arena.arenaId));
    expect(await request(arena)).toEqual(errorOf("bookings_paused"));
    expect(await request(arena, input)).toEqual({ status: 201, body: booking });
    expect(await eventsOf(arena)).toEqual(["reserva_pedida"]);
  });

  it("com outro horário, avisa em vez de duplicar", async () => {
    const arena = await openArena();
    const input = { requestId: crypto.randomUUID() };
    await book(arena, input);
    expect(await request(arena, { ...input, startsAt: SEVEN_PM + HOUR })).toEqual(
      errorOf("request_id_reused"),
    );
    expect(await request(arena, { ...input, startsAt: at(TODAY, "12:00") })).toEqual(
      errorOf("slot_unavailable"),
    );
    expect(await rowsOf(arena)).toHaveLength(1);
  });

  it("recusado não conta no funil", async () => {
    const arena = await openArena();
    await book(arena);
    expect(await request(arena)).toEqual(errorOf("slot_taken"));
    expect(await request(arena, { startsAt: at(TODAY, "12:00") })).toEqual(
      errorOf("slot_unavailable"),
    );
    expect(await eventsOf(arena)).toEqual(["reserva_pedida"]);
  });
});

// --- Link da reserva ---

describe("link da reserva", () => {
  /** Valor e identificador lidos do código: campos 54 e 62. */
  const paymentIn = (code: string) => {
    const fields = new Map<string, string>();
    for (let i = 0; i < code.length; ) {
      const end = i + 4 + Number(code.slice(i + 2, i + 4));
      fields.set(code.slice(i, i + 2), code.slice(i + 4, end));
      i = end;
    }
    return { amount: fields.get("54"), txid: fields.get("62")?.slice(4) };
  };

  it("vencido, aparece como expirada e o horário volta a ficar livre", async () => {
    const arena = await openArena({ hours: [{ start: "19:00", end: "20:00" }], holdMinutes: 60 });
    const { token, expiresAt } = await book(arena);
    expect(await freeTimes(arena)).toEqual([]);

    vi.setSystemTime(expiresAt! - 1);
    expect((await open(token)).body.status).toBe("solicitada");
    expect(await request(arena)).toEqual(errorOf("slot_taken"));

    vi.setSystemTime(expiresAt!);
    const expired = { status: "expirada", expiresAt, pix: null, paid: false };
    expect((await open(token)).body).toMatchObject(expired);
    expect(await freeTimes(arena)).toEqual(["19:00"]);

    const next = await book(arena);
    expect(await freeTimes(arena)).toEqual([]);
    expect((await open(token)).body).toMatchObject(expired);
    expect((await open(next.token)).body.status).toBe("solicitada");
  });

  it("o código Pix tem o valor da reserva, mesmo que o preço mude depois", async () => {
    const arena = await openArena({ prices: [{ ...NIGHT, centsPerHour: 12_345 }] });
    const { token } = await book(arena, { durationMinutes: 120 });
    await db
      .update(priceRules)
      .set({ centsPerHour: 1 })
      .where(eq(priceRules.courtId, arena.courtId));

    const { body } = await open(token);
    const { code } = body.pix!;
    expect(body.priceCents).toBe(24_690);
    expect(isPixCodeIntact(code)).toBe(true);
    expect(code).toContain("arena@example.com");
    expect(paymentIn(code)).toEqual({ amount: "246.90", txid: (await rowOf(token)).txid });
  });

  it("só mostra o Pix enquanto a reserva vale e não foi paga", async () => {
    const arena = await openArena();
    const shown = async (data: Partial<typeof bookings.$inferInsert>) => {
      const { token } = await book(arena);
      await db.update(bookings).set(data).where(eq(bookings.token, token));
      const { body } = await open(token);
      await db.delete(bookings).where(eq(bookings.token, token));
      return { pix: body.pix !== null, paid: body.paid, deadline: body.expiresAt !== null };
    };
    expect(await shown({ status: "solicitada" })).toEqual({
      pix: true,
      paid: false,
      deadline: true,
    });
    expect(await shown({ paidAt: NOW })).toEqual({ pix: false, paid: true, deadline: true });
    const settled = { paid: false, deadline: false };
    expect(await shown({ status: "confirmada" })).toEqual({ pix: true, ...settled });
    expect(await shown({ status: "concluida" })).toEqual({ pix: true, ...settled });
    expect(await shown({ status: "recusada" })).toEqual({ pix: false, ...settled });
    expect(await shown({ status: "cancelada" })).toEqual({ pix: false, ...settled });
    expect(await shown({ status: "expirada" })).toEqual({
      pix: false,
      paid: false,
      deadline: true,
    });
  });

  it("abre sem Pix quando o cadastro não gera um código", async () => {
    const broken = [
      { pixKey: null },
      { pixKey: "nao-e-chave" },
      { pixReceiverName: "***" },
      { city: "東京" },
    ];
    for (const settings of broken) {
      const arena = await openArena(settings);
      const booking = await book(arena);
      expect(booking.pix, JSON.stringify(settings)).toBeNull();
      expect(await open(booking.token)).toEqual({ status: 200, body: booking });
    }
  });

  it("token inexistente e malformado dão exatamente a mesma resposta", async () => {
    for (const token of [newId(), "1", "A".repeat(25), "x".repeat(300), "%20"]) {
      expect(await open(token), token).toEqual(NOT_FOUND);
      expect(await cancel(token), token).toEqual(NOT_FOUND);
    }
  });
});

describe("cancelar pelo link", () => {
  it("libera o horário, e repetir devolve o mesmo sem soltar o de outro", async () => {
    const arena = await openArena();
    const booking = await book(arena);
    const cancelled = {
      status: 200,
      body: { ...booking, status: "cancelada", expiresAt: null, pix: null },
    };
    expect(await Promise.all([cancel(booking.token), cancel(booking.token)])).toEqual([
      cancelled,
      cancelled,
    ]);
    expect(await slotsOf(arena)).toEqual([]);

    const next = await book(arena);
    expect(await cancel(booking.token)).toEqual(cancelled);
    expect((await open(next.token)).body.status).toBe("solicitada");
    expect(await slotsOf(arena)).toHaveLength(2);

    // Já cancelada, continua respondendo o mesmo depois do horário do jogo.
    vi.setSystemTime(SEVEN_PM + HOUR);
    expect(await cancel(booking.token)).toEqual(cancelled);
  });

  it("vale para reserva confirmada, até o horário começar", async () => {
    const arena = await openArena();
    const confirmed = async () => {
      const { token } = await book(arena);
      const { id } = await rowOf(token);
      expect(await confirmBooking(db, id, NOW)).toMatchObject({ ok: true });
      return token;
    };
    const first = await confirmed();
    vi.setSystemTime(SEVEN_PM - 1);
    expect((await cancel(first)).body.status).toBe("cancelada");

    vi.setSystemTime(NOW);
    const second = await confirmed();
    vi.setSystemTime(SEVEN_PM);
    expect(await cancel(second)).toEqual(
      errorOf("invalid_transition", "O horário já começou. Para cancelar, fale com a quadra."),
    );
    expect((await open(second)).body.status).toBe("confirmada");
    expect(await slotsOf(arena)).toHaveLength(2);
  });

  it("depois de vencer, recusa, tenha ou não outra pessoa no horário", async () => {
    const arena = await openArena({ holdMinutes: 60 });
    const { token } = await book(arena);
    vi.setSystemTime(NOW + HOUR);
    expect(await cancel(token)).toEqual(errorOf("invalid_transition"));
    expect((await rowOf(token)).status).toBe("solicitada");

    const next = await book(arena);
    expect(await cancel(token)).toEqual(errorOf("invalid_transition"));
    expect((await open(token)).body.status).toBe("expirada");
    expect((await open(next.token)).body.status).toBe("solicitada");
  });

  it("se a quadra recusa no mesmo instante, não diz que cancelou", async () => {
    const { token } = await book(await openArena());
    const { id } = await rowOf(token);
    // O dono age depois da leitura e antes da gravação.
    const racing = {
      prepare: (query: string) => server.env.DB.prepare(query),
      batch: async (statements: D1PreparedStatement[]) => {
        await releaseSlots(db, [id], "recusada", NOW);
        return server.env.DB.batch(statements);
      },
    } as D1Database;
    expect(
      await call("POST", `/api/public/bookings/${token}/cancel`, undefined, racing),
    ).toEqual(errorOf("invalid_transition"));
    expect((await open(token)).body.status).toBe("recusada");
  });

  it("recusada ou concluída não muda", async () => {
    const arena = await openArena();
    const { token } = await book(arena);
    await releaseSlots(db, [(await rowOf(token)).id], "recusada", NOW);
    expect(await cancel(token)).toEqual(errorOf("invalid_transition"));
    expect((await open(token)).body.status).toBe("recusada");

    const done = await book(arena);
    await db.update(bookings).set({ status: "concluida" }).where(eq(bookings.token, done.token));
    expect(await cancel(done.token)).toEqual(errorOf("invalid_transition"));
  });
});

// --- Privacidade ---

describe("privacidade", () => {
  /** Tudo o que identifica quem reservou, em qualquer formato que a API guarde. */
  const personal = ["Fulano", "Secreto", "912345678", "91234-5678", "Anotação do dono"];

  it("nenhuma resposta pública traz quem reservou nem o motivo da ocupação", async () => {
    const arena = await openArena();
    const mine = await book(arena);
    const manual = await occupySlots(
      db,
      {
        arenaId: arena.arenaId,
        courtId: arena.courtId,
        startsAt: SEVEN_PM + 2 * HOUR,
        durationMinutes: 60,
        status: "confirmada",
        origin: "manual",
        customerName: SECRET.name,
        customerPhone: SECRET.phone,
        note: "Anotação do dono",
        priceCents: 12_000,
        expiresAt: null,
        requestId: crypto.randomUUID(),
      },
      NOW,
    );
    if (!manual.ok) throw new Error(manual.code);

    const listing = await search(arena);
    const responses = [
      listing,
      await request(arena),
      await request(arena, { startsAt: SEVEN_PM + 2 * HOUR }),
      { status: 201, body: mine },
      await open(mine.token),
      await open(manual.booking.token),
      await cancel(mine.token),
      await cancel(mine.token),
    ];
    const rows = await rowsOf(arena);
    const internal = rows.flatMap(({ id, requestId }) => [id, requestId!]);
    const { id: ownerId, email } = arena.owner;
    for (const response of responses) {
      const json = JSON.stringify(response);
      for (const value of [...personal, ...internal, ownerId, email]) {
        expect(json).not.toContain(value);
      }
    }
    // A consulta só tem os horários livres: nada aponta para uma reserva ou diz por que falta.
    const keys = new Set<string>();
    JSON.stringify(listing.body, (key, value) => {
      if (/^\D/.test(key)) keys.add(key);
      return value;
    });
    expect([...keys].sort().join(" ")).toBe(
      "bookableFrom courtId courts date durationMinutes endsAt open priceCents starts startsAt time",
    );
    // Pedido e reserva do dono recusam com a mesma resposta.
    expect(responses[1]).toEqual(responses[2]);
    expect(responses[1]).toEqual(errorOf("slot_taken"));
  });

  it("dado pessoal, token e código Pix não vão para o log, nem com o banco falhando", async () => {
    const output: unknown[] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...args) => void output.push(...args));
    }
    const arena = await openArena();
    const { token, pix } = await book(arena);
    await open(token);
    await request(arena);
    expect(output).toEqual([]);

    await db.run(sql`create trigger falha before insert on bookings
      begin select raise(abort, 'falha simulada'); end`);
    await db.run(sql`create trigger falha_2 before update on bookings
      begin select raise(abort, 'falha simulada'); end`);
    try {
      const failure = errorOf("internal_error");
      expect(await request(arena, { startsAt: SEVEN_PM + HOUR })).toEqual(failure);
      expect(await cancel(token)).toEqual(failure);
    } finally {
      await db.run(sql`drop trigger falha`);
      await db.run(sql`drop trigger falha_2`);
    }
    const logged = output
      .map((item) => (item instanceof Error ? `${item.stack} ${String(item.cause)}` : String(item)))
      .join("\n");
    expect(logged).toContain("falha simulada");
    for (const value of [...personal, token, pix!.code]) expect(logged).not.toContain(value);
  });
});
