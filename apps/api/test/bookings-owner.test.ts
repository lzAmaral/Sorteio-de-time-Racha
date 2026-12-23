import { ERROR_STATUS, MAX_RECURRING_MINUTES } from "@racha/contracts";
import type {
  Agenda,
  Booking,
  ErrorCode,
  ManualBookingInput,
  RecurringBookingInput,
  RecurringBookingResult,
} from "@racha/contracts";
import { addDays, availableStarts, bookingBlocks, localToUtc, occupiesCourt } from "@racha/core";
import type { Weekday } from "@racha/core";
import { createDb } from "@racha/db";
import type { Db } from "@racha/db";
import { bookings, bookingSlots, recurringBookings } from "@racha/db/bookings";
import { courts, entitlements, openingHours, priceRules, usageEvents } from "@racha/db/schema";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import type { Bindings } from "../src/env";
import { MAX_PER_DAY, occupySlots, releaseSlots } from "../src/modules/bookings/slots";
import type { NewBooking } from "../src/modules/bookings/slots";
import { seedArena } from "./support/seed";
import type { Seed } from "./support/seed";
import { startWorker } from "./support/worker";
import type { TestWorker } from "./support/worker";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const at = (date: string, time: string) => localToUtc({ date, time });

/** Segunda-feira, 9h em Brasília. */
const NOW = at("2027-01-04", "09:00");
const WEDNESDAY = "2027-01-06";
const SEVEN_PM = at(WEDNESDAY, "19:00");

/** Todo dia, das 18h à 01h, a R$ 120 por hora. */
const EVERY_NIGHT = ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).map((weekday) => ({
  weekday,
  start: "18:00",
  end: "01:00",
}));

let server: TestWorker;
let db: Db;
let mine: Seed;

beforeAll(async () => {
  server = await startWorker();
  db = createDb(server.env.DB);
}, 60_000);

afterAll(() => server.close());

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  await db.delete(bookings);
  await db.delete(recurringBookings);
  mine = await seedArena(db);
  const ranges = [mine.courtId, mine.otherCourtId].flatMap((courtId) =>
    EVERY_NIGHT.map((range) => ({ courtId, ...range })),
  );
  await db.insert(openingHours).values(ranges);
  await db.insert(priceRules).values(ranges.map((range) => ({ ...range, centsPerHour: 12_000 })));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Chama a API como o dono de `mine`, ou de outra conta. */
async function call<T = never>(
  method: string,
  path: string,
  body?: object,
  { as = mine.owner, env = server.env }: { as?: Seed["owner"]; env?: Bindings } = {},
) {
  const response = await createApp({ currentAccount: async () => as }).request(
    path,
    {
      method,
      ...(body && {
        body: JSON.stringify(body),
        headers: { "Content-Type": "application/json" },
      }),
    },
    env,
  );
  return { status: response.status, body: (await response.json()) as T };
}

const errorOf = (code: ErrorCode, message: unknown = expect.any(String)) => ({
  status: ERROR_STATUS[code],
  body: { error: { code, message } },
});

const agenda = async (from: string, until = from) => {
  const path = `/api/arenas/${mine.arenaId}/bookings?from=${from}&until=${until}`;
  const { status, body } = await call<Agenda>("GET", path);
  expect(status, JSON.stringify(body)).toBe(200);
  return body;
};

const patch = (id: string, body: object, env?: Bindings) =>
  call<Booking>("PATCH", `/api/bookings/${id}`, body, { env });

/** Banco em que alguém age logo antes da gravação, reconhecida pelo número de comandos. */
const envWith = (statementCount: number, beforeSave: () => Promise<unknown>): Bindings => ({
  ...server.env,
  DB: {
    prepare: (query: string) => server.env.DB.prepare(query),
    async batch(statements: D1PreparedStatement[]) {
      if (statements.length === statementCount) await beforeSave();
      return server.env.DB.batch(statements);
    },
  } as unknown as D1Database,
});

const manualInput = (data: Partial<ManualBookingInput> = {}): ManualBookingInput => ({
  requestId: crypto.randomUUID(),
  courtId: mine.courtId,
  startsAt: SEVEN_PM,
  durationMinutes: 60,
  customerName: "Cliente do balcão",
  ...data,
});

const postManual = (data?: Partial<ManualBookingInput>) =>
  call<Booking>("POST", `/api/arenas/${mine.arenaId}/bookings`, manualInput(data));

/** Pedido feito pela página, no prazo. */
async function request(data: Partial<NewBooking> = {}) {
  const result = await occupySlots(
    db,
    {
      arenaId: mine.arenaId,
      courtId: mine.courtId,
      startsAt: SEVEN_PM,
      durationMinutes: 60,
      status: "solicitada",
      origin: "online",
      customerName: "Cliente da página",
      customerPhone: "+5511912345678",
      note: null,
      priceCents: 12_000,
      expiresAt: NOW + HOUR,
      requestId: crypto.randomUUID(),
      ...data,
    },
    NOW,
  );
  if (!result.ok) throw new Error(result.code);
  return result.booking;
}

const rowOf = async (id: string) =>
  (await db.select().from(bookings).where(eq(bookings.id, id)).get())!;

const eventsOf = async (arenaId = mine.arenaId) =>
  (await db.select().from(usageEvents).where(eq(usageEvents.arenaId, arenaId))).map(
    ({ name }) => name,
  );

const idsOf = (list: { id: string }[]) => list.map(({ id }) => id);

/** Cada reserva que segura horário tem exatamente os seus blocos, e não sobra nenhum. */
async function expectConsistent() {
  const expected = (await db.select().from(bookings))
    .filter(({ status }) => occupiesCourt(status))
    .flatMap(({ id, courtId, startsAt, endsAt }) =>
      bookingBlocks(startsAt, (endsAt - startsAt) / MINUTE).map(
        (block) => `${courtId} ${block} ${id}`,
      ),
    );
  const actual = (await db.select().from(bookingSlots)).map(
    (slot) => `${slot.courtId} ${slot.startsAt} ${slot.bookingId}`,
  );
  expect(actual.sort()).toEqual(expected.sort());
}

describe("agenda", () => {
  it("traz o que começa no período, em ordem e em todos os estados", async () => {
    await request({ startsAt: at("2027-01-05", "23:30") }); // véspera, mesmo invadindo o dia
    const midnight = await request({ startsAt: at(WEDNESDAY, "00:30") });
    const refused = await request();
    await releaseSlots(db, [refused.id], "recusada", NOW);
    const evening = await request({ note: "Trazer bola", expiresAt: null });
    const other = await request({ courtId: mine.otherCourtId, startsAt: SEVEN_PM + HOUR });
    const last = await request({ startsAt: at("2027-01-07", "23:30") });
    // Outro cliente: o mesmo telefone já teria pedidos demais nesta quadra.
    await request({ startsAt: at("2027-01-08", "00:30"), customerPhone: "+5511900000000" });
    const theirs = await seedArena(db);
    await request({ arenaId: theirs.arenaId, courtId: theirs.courtId });

    const { bookings: list } = await agenda(WEDNESDAY, "2027-01-07");
    expect(list.map(({ startsAt }) => startsAt)).toEqual(
      [midnight, refused, evening, other, last].map(({ startsAt }) => startsAt),
    );
    expect(new Set(idsOf(list))).toEqual(new Set(idsOf([midnight, refused, evening, other, last])));
    expect(list.find(({ id }) => id === refused.id)?.status).toBe("recusada");
    expect(list.find(({ id }) => id === evening.id)).toEqual({
      id: evening.id,
      courtId: mine.courtId,
      status: "solicitada",
      origin: "online",
      startsAt: SEVEN_PM,
      endsAt: SEVEN_PM + HOUR,
      customerName: "Cliente da página",
      customerPhone: "+5511912345678",
      note: "Trazer bola",
      priceCents: 12_000,
      expiresAt: null,
      paidAt: null,
      recurringBookingId: null,
      token: evening.token,
      createdAt: NOW,
    });
  });

  it("a noite que passa da meia-noite se monta pedindo o dia seguinte", async () => {
    const [friday, saturday] = ["2027-01-08", "2027-01-09"];
    await request({ startsAt: at(friday, "00:00") }); // ainda é a noite de quinta
    const late = await request({ startsAt: at(friday, "23:00") });
    const dawn = await request({ startsAt: at(saturday, "00:00") });
    await request({ startsAt: at(saturday, "20:00") });

    // O que a tela faz: os inícios do dia de funcionamento dizem o que é da noite de sexta.
    const night = availableStarts({
      openingHours: EVERY_NIGHT,
      busy: [],
      date: friday,
      durationMinutes: 30,
      now: 0,
    });
    const starts = new Set(night.map(({ startsAt }) => startsAt));
    const { bookings: list } = await agenda(friday, saturday);
    expect(list).toHaveLength(4);
    expect(idsOf(list.filter(({ startsAt }) => starts.has(startsAt)))).toEqual(idsOf([late, dawn]));
  });

  it("pedidos pendentes vêm de qualquer data, do prazo mais curto ao mais longo", async () => {
    const day = (n: number) => at(addDays(WEDNESDAY, n), "19:00");
    const noDeadline = await request({ startsAt: day(0), expiresAt: null });
    const later = await request({ startsAt: day(1), expiresAt: NOW + 2 * HOUR });
    const sooner = await request({ startsAt: day(50), expiresAt: NOW + 1 });
    const overdue = await request({ startsAt: day(2), expiresAt: NOW });
    const confirmed = await request({ startsAt: day(3) });
    await patch(confirmed.id, { status: "confirmada" });

    const { bookings: list, pending } = await agenda(addDays(WEDNESDAY, 2));
    expect(idsOf(pending)).toEqual(idsOf([sooner, later, noDeadline]));
    // O vencido aparece no dia dele como expirado, embora ninguém tenha tomado o horário.
    expect(list).toMatchObject([{ id: overdue.id, status: "expirada" }]);
    expect((await rowOf(overdue.id)).status).toBe("solicitada");
  });

  it("continua acessível com a mensalidade vencida, e o dono responde e lança", async () => {
    const { arenaId } = mine;
    const month = 30 * 24 * HOUR;
    await db.insert(entitlements).values({ arenaId, startsAt: NOW - month, endsAt: NOW - 1 });
    const { id } = await request();
    expect(idsOf((await agenda(WEDNESDAY)).pending)).toEqual([id]);
    expect((await patch(id, { status: "confirmada" })).status).toBe(200);
    expect((await postManual({ startsAt: SEVEN_PM + HOUR })).status).toBe(201);
  });
});

describe("reserva manual", () => {
  it("nasce confirmada, com o preço da tabela, e não entra no funil", async () => {
    const { status, body } = await postManual({
      durationMinutes: 90,
      customerPhone: "(11) 3123-4567",
      note: "Paga na hora",
    });
    expect(status).toBe(201);
    expect(body).toMatchObject({
      status: "confirmada",
      origin: "manual",
      endsAt: SEVEN_PM + 90 * MINUTE,
      customerPhone: "+551131234567",
      note: "Paga na hora",
      priceCents: 18_000,
      expiresAt: null,
      paidAt: null,
    });
    expect((await agenda(WEDNESDAY)).bookings).toEqual([body]);
    expect((await patch(body.id, { status: "confirmada" })).body).toEqual(body);
    expect(await eventsOf()).toEqual([]);
    await expectConsistent();
  });

  it("aceita horário fora do funcionamento, em cima da hora ou que já começou", async () => {
    for (const startsAt of [at(WEDNESDAY, "10:00"), NOW, NOW - HOUR]) {
      const result = await postManual({ startsAt, priceCents: 5_000 });
      expect(result).toMatchObject({ status: 201, body: { startsAt, priceCents: 5_000 } });
    }
  });

  it("sem preço na tabela, pede o valor e aceita o mesmo pedido com ele", async () => {
    // Das 17h às 19h: só a segunda hora tem preço.
    const input = manualInput({ startsAt: at(WEDNESDAY, "17:00"), durationMinutes: 120 });
    const send = (data: object) =>
      call("POST", `/api/arenas/${mine.arenaId}/bookings`, { ...input, ...data });
    expect(await send({})).toEqual(
      errorOf(
        "slot_unavailable",
        "Esse horário não tem preço na tabela. Informe o valor da reserva.",
      ),
    );
    expect(await db.select().from(bookings)).toEqual([]);
    expect(await send({ priceCents: 0 })).toMatchObject({ status: 201, body: { priceCents: 0 } });
  });

  it("toma o horário de pedido vencido, mas não o de pedido no prazo", async () => {
    const overdue = await request({ expiresAt: NOW });
    const valid = await request({ startsAt: SEVEN_PM + 2 * HOUR });
    expect((await postManual({ durationMinutes: 120 })).status).toBe(201);
    expect((await rowOf(overdue.id)).status).toBe("expirada");

    // Encosta meia hora no pedido que ainda vale.
    const overlapping = { startsAt: SEVEN_PM + 2.5 * HOUR, priceCents: 1 };
    expect(await postManual(overlapping)).toEqual(
      errorOf("slot_taken", "Já existe uma reserva ou um pedido nesse horário."),
    );
    expect((await rowOf(valid.id)).status).toBe("solicitada");
    await expectConsistent();
  });

  it("repetir o envio não duplica, e com outro horário avisa", async () => {
    const input = manualInput();
    const send = (data = {}) =>
      call<Booking>("POST", `/api/arenas/${mine.arenaId}/bookings`, { ...input, ...data });
    const results = await Promise.all(Array.from({ length: 5 }, () => send()));
    expect(results).toEqual(Array(5).fill({ status: 201, body: results[0]!.body }));
    expect(await send({ startsAt: SEVEN_PM + HOUR })).toEqual(errorOf("request_id_reused"));
    expect(await db.select().from(bookings)).toHaveLength(1);
  });
});

describe("responder ao pedido", () => {
  it("confirmar conta uma vez no funil, mesmo repetido ou simultâneo", async () => {
    const { id } = await request();
    const confirm = () => patch(id, { status: "confirmada" });
    const results = [...(await Promise.all([confirm(), confirm(), confirm()])), await confirm()];
    for (const result of results) {
      expect(result).toMatchObject({ status: 200, body: { id, status: "confirmada" } });
    }
    expect(await eventsOf()).toEqual(["reserva_confirmada"]);
  });

  it("confirmar enquanto o cliente cancela nunca deixa o horário preso", async () => {
    let confirmed = 0;
    for (let round = 0; round < 10; round++) {
      const { id } = await request();
      const cancel = () => releaseSlots(db, [id], "cancelada", NOW);
      const change = { status: "confirmada", paid: true };
      // Nas pares, o cliente cancela entre a leitura e a gravação do dono.
      const [result] = await Promise.all(
        round % 2 ? [patch(id, change), cancel()] : [patch(id, change, envWith(2, cancel))],
      );
      const { status, paidAt } = await rowOf(id);
      if (result.status === 200) confirmed++;
      else expect(result).toEqual(errorOf("invalid_transition"));
      expect(paidAt).toBe(result.status === 200 ? NOW : null);
      expect(status).toBe("cancelada");
      if (round % 2 === 0) expect(result.status).toBe(409);
      await expectConsistent();
    }
    expect(await eventsOf()).toHaveLength(confirmed);
  });

  it.each(["recusada", "cancelada"] as const)("%s libera o horário para outro", async (status) => {
    const { id } = await request();
    const released = await patch(id, { status, note: "Quadra em obra" });
    expect(released).toMatchObject({ status: 200, body: { status, note: "Quadra em obra" } });
    const next = await request();
    // Repetir devolve a mesma reserva e não derruba quem veio depois.
    expect(await patch(id, { status })).toEqual(released);
    expect((await rowOf(next.id)).status).toBe("solicitada");
    expect(await eventsOf()).toEqual([]);
    await expectConsistent();
  });

  it("pedido vencido não aceita resposta, tenha o horário sido tomado ou não", async () => {
    const { id } = await request({ expiresAt: NOW });
    const answers = ["confirmada", "recusada", "cancelada"];
    const expectExpired = async () => {
      for (const status of answers) {
        const result = await patch(id, { status, paid: true, note: "Pagou" });
        expect(result).toEqual(errorOf("request_expired"));
      }
      expect(await rowOf(id)).toMatchObject({ paidAt: null, note: null });
    };
    await expectExpired();
    await postManual();
    await expectExpired();
    expect(await eventsOf()).toEqual([]);
  });
});

describe("mudar a reserva", () => {
  it("vários campos mudam juntos, ou nenhum muda", async () => {
    const { id } = await request();
    const all = await patch(id, { status: "confirmada", paid: true, note: "Sinal de R$ 50" });
    expect(all.body).toMatchObject({ status: "confirmada", paidAt: NOW, note: "Sinal de R$ 50" });
    // Já confirmada: o estado se repete e o resto vale.
    const noNote = await patch(id, { status: "confirmada", note: null });
    expect(noNote).toEqual({ status: 200, body: { ...all.body, note: null } });

    // Confirmada não pode ser recusada: o pagamento e a observação ficam como estavam.
    expect(await patch(id, { status: "recusada", paid: false, note: "X" })).toEqual(
      errorOf("invalid_transition"),
    );
    await patch(id, { status: "cancelada" });
    expect(await patch(id, { status: "confirmada", paid: false, note: "X" })).toEqual(
      errorOf("invalid_transition"),
    );
    expect(await rowOf(id)).toMatchObject({ status: "cancelada", paidAt: NOW, note: null });
  });

  it("marcar como pago de novo mantém a data, e dá para desmarcar", async () => {
    const { id } = (await postManual()).body;
    expect((await patch(id, { paid: true })).body.paidAt).toBe(NOW);
    vi.setSystemTime(NOW + HOUR);
    expect((await patch(id, { paid: true })).body.paidAt).toBe(NOW);
    expect((await patch(id, { paid: false })).body).toMatchObject({
      status: "confirmada",
      paidAt: null,
    });
  });

  it("só conclui depois que começa, e o horário continua ocupado", async () => {
    const { id } = (await postManual()).body;
    const pending = await request({ startsAt: SEVEN_PM - HOUR, expiresAt: null });
    vi.setSystemTime(SEVEN_PM - 1);
    expect(await patch(id, { status: "concluida" })).toEqual(
      errorOf("invalid_transition", "Só dá para concluir a reserva depois que ela começar."),
    );
    vi.setSystemTime(SEVEN_PM);
    for (let i = 0; i < 2; i++) {
      const done = await patch(id, { status: "concluida", paid: true });
      expect(done).toMatchObject({ status: 200, body: { status: "concluida", paidAt: SEVEN_PM } });
    }
    expect(await patch(id, { status: "cancelada" })).toEqual(errorOf("invalid_transition"));
    expect(await patch(pending.id, { status: "concluida" })).toEqual(errorOf("invalid_transition"));
    expect(await postManual()).toEqual(errorOf("slot_taken"));
    await expectConsistent();
  });
});

describe("horário fixo", () => {
  const input = (data: Partial<RecurringBookingInput> = {}): RecurringBookingInput => ({
    requestId: crypto.randomUUID(),
    courtId: mine.courtId,
    weekday: 3,
    time: "19:00",
    durationMinutes: 60,
    from: WEDNESDAY,
    until: "2028-01-05",
    customerName: "Racha da quarta",
    ...data,
  });
  const post = (data: RecurringBookingInput, env?: Bindings) =>
    call<RecurringBookingResult>("POST", `/api/arenas/${mine.arenaId}/recurring-bookings`, data, {
      env,
    });
  const remove = (id: string) =>
    call<{ id: string; cancelledCount: number }>("DELETE", `/api/recurring-bookings/${id}`);

  const week = (n: number) => addDays(WEDNESDAY, 7 * n);
  const year = Array.from({ length: 53 }, (_, i) => ({ date: week(i), status: "livre" }));
  const yearWithout = (...weeks: number[]) =>
    year.map((date, i) => (weeks.includes(i) ? { ...date, status: "conflito" } : date));

  async function create(data?: Partial<RecurringBookingInput>) {
    const { body } = await post(input(data));
    if (!body.created) throw new Error("O horário fixo não foi criado");
    return body;
  }

  it("de um ano sem conflito cria as 53 datas, com o preço da tabela", async () => {
    const { status, body } = await post(input({ note: "Mensalista" }));
    expect({ status, body }).toEqual({
      status: 200,
      body: { created: true, id: expect.any(String), occurrences: year },
    });
    const rows = await db.select().from(bookings);
    expect(rows).toHaveLength(53);
    expect((await agenda(week(52))).bookings).toMatchObject([
      {
        status: "confirmada",
        origin: "fixo",
        recurringBookingId: body.created && body.id,
        startsAt: at(week(52), "19:00"),
        customerName: "Racha da quarta",
        customerPhone: null,
        note: "Mensalista",
        priceCents: 12_000,
      },
    ]);
    expect(await eventsOf()).toEqual([]);
    await expectConsistent();
  });

  it("com conflito não cria nada e diz as datas; com skipConflicts, cria as livres", async () => {
    await request({ startsAt: at(week(1), "19:30") });
    await request({ startsAt: at(week(2), "19:00"), expiresAt: NOW }); // vencido não atrapalha
    await postManual({ startsAt: at(week(30), "18:00"), durationMinutes: 90 });
    await request({ startsAt: at(week(5), "20:00") }); // encosta, sem sobrepor

    const data = input();
    const occurrences = yearWithout(1, 30);
    expect(await post(data)).toEqual({ status: 200, body: { created: false, occurrences } });
    expect(await db.select().from(recurringBookings)).toEqual([]);

    // Nada foi criado, então a tela confirma com a mesma `requestId`.
    const skipped = await post({ ...data, skipConflicts: true });
    expect(skipped.body).toEqual({ created: true, id: expect.any(String), occurrences });
    const created = await db.select().from(bookings).where(eq(bookings.origin, "fixo"));
    expect(created).toHaveLength(51);
    await expectConsistent();
    // Repetir devolve a mesma resposta, e não as próprias datas como conflito.
    expect(await post({ ...data, skipConflicts: true })).toEqual(skipped);
  });

  it("acha o conflito que só aparece depois da meia-noite da última data", async () => {
    await postManual({ startsAt: at("2028-01-06", "00:00") });
    const { body } = await post(input({ time: "23:30" }));
    expect(body).toEqual({ created: false, occurrences: yearWithout(52) });
  });

  it("repetido ou simultâneo não duplica; com outros dados, avisa", async () => {
    const data = input();
    const results = await Promise.all(Array.from({ length: 5 }, () => post(data)));
    expect(results).toEqual(Array(5).fill(results[0]));
    expect(results[0]!.body).toMatchObject({ created: true, occurrences: year });
    expect(await post({ ...data, time: "20:00" })).toEqual(errorOf("request_id_reused"));
    expect(await db.select().from(recurringBookings)).toHaveLength(1);
    expect(await db.select().from(bookings)).toHaveLength(53);
  });

  it("o segundo toque não vê as datas do primeiro como conflito", async () => {
    const data = input();
    const { DB } = server.env;
    // O primeiro envio termina logo antes de o segundo ler a ocupação da quadra.
    const prepare = (query: string) => {
      const statement = DB.prepare(query);
      if (!query.includes('"ends_at" > ?')) return statement;
      const raw = async (values: unknown[]) => {
        await post(data);
        return statement.bind(...values).raw();
      };
      return { bind: (...values: unknown[]) => ({ raw: () => raw(values) }) };
    };
    const batch: D1Database["batch"] = (statements) => DB.batch(statements);
    const env = { ...server.env, DB: { prepare, batch } as unknown as D1Database };
    expect((await post(data, env)).body).toMatchObject({ created: true, occurrences: year });
    expect(await db.select().from(recurringBookings)).toHaveLength(1);
  });

  it("perde a disputa por uma data e responde com o conflito de agora", async () => {
    const compete = () => request({ startsAt: at(week(7), "19:00") });
    const lost = await post(input(), envWith(6, compete));
    expect(lost.body).toEqual({ created: false, occurrences: yearWithout(7) });
    expect(await db.select().from(bookings)).toHaveLength(1);

    // Quem pediu para pular os conflitos pula também o que surgiu no caminho.
    const once = vi.fn(async () => {
      if (once.mock.calls.length === 1) await request({ startsAt: at(week(8), "19:00") });
    });
    const skipped = await post(input({ skipConflicts: true }), envWith(6, once));
    expect(skipped.body).toMatchObject({ created: true, occurrences: yearWithout(7, 8) });
    await expectConsistent();
  });

  it("perdendo sempre, desiste sem erro e sem criar nada", async () => {
    let lost = 0;
    const env = envWith(6, () => request({ startsAt: at(week(lost++), "19:00") }));
    const { body } = await post(input({ skipConflicts: true }), env);
    expect(body).toEqual({ created: false, occurrences: yearWithout(0, 1, 2) });
    expect(lost).toBe(3);
    expect(await db.select().from(recurringBookings)).toEqual([]);
  });

  it("em disputa com pedidos de verdade, cada data fica com um só", async () => {
    for (let round = 0; round < 5; round++) {
      await db.delete(bookings);
      await db.delete(recurringBookings);
      const [fixed, online] = await Promise.all([
        post(input()),
        request({ startsAt: at(week(3), "19:00") }).catch(() => null),
      ]);
      expect(fixed.body.created).toBe(online === null);
      if (online) expect(fixed.body.occurrences).toEqual(yearWithout(3));
      await expectConsistent();
    }
  });

  it("sem preço na tabela pede o valor, que vale para todas as datas", async () => {
    const early = { time: "08:00", until: week(1) };
    expect(await post(input(early))).toEqual(errorOf("slot_unavailable"));
    await create({ ...early, priceCents: 7_000 });
    const rows = await db.select().from(bookings);
    expect(rows.map(({ priceCents }) => priceCents)).toEqual([7_000, 7_000]);
  });

  it("passando do limite do dia, diz quando dá para continuar", async () => {
    for (let i = 0; i < MAX_PER_DAY.recurring; i++) {
      const { id } = await create({ until: week(1) });
      await remove(id);
    }
    expect(await post(input())).toEqual(
      errorOf("limit_reached", expect.stringMatching(/60 horários fixos.*Continue amanhã/)),
    );
  });

  it("o maior que dá para criar e excluir gasta pouco da cota de gravação do banco", async () => {
    let written = 0;
    const counting = {
      prepare: (query: string) => server.env.DB.prepare(query),
      async batch(statements: D1PreparedStatement[]) {
        const results = await server.env.DB.batch(statements);
        for (const { meta } of results) written += meta.rows_written;
        return results;
      },
    } as unknown as D1Database;
    const env = { ...server.env, DB: counting };
    const largest = input({ durationMinutes: MAX_RECURRING_MINUTES, priceCents: 1 });
    const { body } = await post(largest, env);
    if (!body.created) throw new Error("O horário fixo não foi criado");
    expect(body.occurrences).toHaveLength(53);
    await call("DELETE", `/api/recurring-bookings/${body.id}`, undefined, { env });
    // Dava 10,5 mil com 24 horas de duração, e a cota grátis do dia é de 100 mil.
    expect(written).toBeGreaterThan(1_000);
    expect(written).toBeLessThan(2_500);
  });

  it("recusa hora fora da grade e período sem data futura", async () => {
    expect(await post(input({ time: "19:15" }))).toEqual(
      errorOf("invalid_input", "O horário deve ser em hora cheia ou meia hora"),
    );
    const thursday = "2027-01-07";
    for (const period of [
      { from: thursday, until: thursday },
      { from: "2026-01-07", until: "2026-12-30" },
    ]) {
      expect(await post(input(period))).toEqual(
        errorOf("invalid_input", "Não há data futura nesse dia da semana e período."),
      );
    }
    expect(await db.select().from(recurringBookings)).toEqual([]);
  });

  it("excluir cancela só as datas que não começaram e libera o horário", async () => {
    const { id } = await create();
    vi.setSystemTime(at(week(2), "19:30")); // a terceira data está em andamento
    expect(await remove(id)).toEqual({ status: 200, body: { id, cancelledCount: 50 } });
    expect(await remove(id)).toEqual({ status: 200, body: { id, cancelledCount: 0 } });

    const rows = await db.select().from(bookings).orderBy(bookings.startsAt);
    expect(rows.map(({ status }) => status)).toEqual([
      ...Array(3).fill("confirmada"),
      ...Array(50).fill("cancelada"),
    ]);
    await expectConsistent();
    const again = await create({ from: week(3) });
    expect(again.occurrences).toEqual(year.slice(3));
  });
});

describe("acesso", () => {
  it("quadra de outra arena, inexistente ou apagada dá 404 e não grava nada", async () => {
    const other = await seedArena(db);
    await db.update(courts).set({ archivedAt: NOW }).where(eq(courts.id, mine.otherCourtId));
    const recurring = { weekday: 3, time: "19:00", from: WEDNESDAY, until: WEDNESDAY };
    for (const courtId of [other.courtId, "0".repeat(25), mine.otherCourtId]) {
      const { startsAt: _, ...input } = manualInput({ courtId, priceCents: 1 });
      const missing = errorOf("not_found", "Quadra não encontrada.");
      expect(await postManual({ courtId, priceCents: 1 })).toEqual(missing);
      const path = `/api/arenas/${mine.arenaId}/recurring-bookings`;
      expect(await call("POST", path, { ...input, ...recurring })).toEqual(missing);
    }
    expect(await db.select().from(bookings)).toEqual([]);
    expect(await db.select().from(recurringBookings)).toEqual([]);
  });

  it("outra conta recebe 404 em cada rota e não muda nada", async () => {
    const { owner: intruder } = await seedArena(db);
    const { id } = await request();
    const recurring = {
      requestId: crypto.randomUUID(),
      courtId: mine.courtId,
      weekday: 3,
      time: "21:00",
      durationMinutes: 60,
      from: WEDNESDAY,
      until: WEDNESDAY,
      customerName: "Fixo",
    };
    const arena = `/api/arenas/${mine.arenaId}`;
    const fixed = await call<{ id: string }>("POST", `${arena}/recurring-bookings`, recurring);
    const snapshot = async () => [
      await db.select().from(bookings),
      await db.select().from(recurringBookings),
      await db.select().from(bookingSlots),
    ];
    const before = await snapshot();
    const attempts: [string, string, object?][] = [
      ["GET", `${arena}/bookings?from=${WEDNESDAY}&until=${WEDNESDAY}`],
      ["POST", `${arena}/bookings`, manualInput({ startsAt: SEVEN_PM + HOUR })],
      ["PATCH", `/api/bookings/${id}`, { status: "confirmada", paid: true, note: "X" }],
      ["PATCH", `/api/bookings/${id}`, { status: "cancelada" }],
      [
        "POST",
        `${arena}/recurring-bookings`,
        { ...recurring, requestId: crypto.randomUUID(), time: "22:00" },
      ],
      ["DELETE", `/api/recurring-bookings/${fixed.body.id}`],
    ];
    for (const [method, path, body] of attempts) {
      const result = await call(method, path, body, { as: intruder });
      expect(result, `${method} ${path}`).toEqual(errorOf("not_found", "Não encontrado."));
    }
    expect(await snapshot()).toEqual(before);
    expect(await eventsOf()).toEqual([]);
  });

  it("falha no banco não leva nome, telefone, observação nem token para o log", async () => {
    const { id, token } = await request();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const fail = (name: string, when: string) =>
      server.env.DB.prepare(
        `CREATE TRIGGER ${name} BEFORE ${when} ON bookings
          BEGIN SELECT RAISE(ABORT, 'falha de teste'); END`,
      ).run();
    await fail("no_insert", "INSERT");
    await fail("no_update", "UPDATE");
    const personal = {
      customerName: "Fulano Secreto",
      customerPhone: "11 95555-4444",
      note: "Observação secreta",
    };
    try {
      const failure = errorOf("internal_error");
      expect(await postManual({ ...personal, startsAt: SEVEN_PM + HOUR })).toEqual(failure);
      expect(await patch(id, { status: "confirmada", note: personal.note })).toEqual(failure);
      expect(await patch(id, { note: personal.note })).toEqual(failure);
      expect(await patch(id, { status: "recusada", note: personal.note })).toEqual(failure);
    } finally {
      await server.env.DB.exec("DROP TRIGGER no_insert; DROP TRIGGER no_update");
    }
    const logged = log.mock.calls
      .flat()
      .map((item) => (item instanceof Error ? `${item.stack} ${item.cause}` : String(item)))
      .join("\n");
    expect(logged).toContain("falha de teste");
    expect(logged).not.toMatch(/Fulano|95555|secreta|Cliente|91234/i);
    expect(logged).not.toContain(token);
  });
});
