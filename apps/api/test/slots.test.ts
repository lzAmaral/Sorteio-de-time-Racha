import { bookingBlocks, occupiesCourt } from "@racha/core";
import { createDb } from "@racha/db";
import type { Db } from "@racha/db";
import { bookings, bookingSlots, recurringBookings } from "@racha/db/bookings";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  busyIntervals,
  confirmBooking,
  MAX_PENDING,
  MAX_PER_DAY,
  occupyRecurringSlots,
  occupySlots,
  releaseSlots,
} from "../src/modules/bookings/slots";
import type { NewBooking, ReachedLimit } from "../src/modules/bookings/slots";
import { seedArena } from "./support/seed";
import type { Seed } from "./support/seed";
import { startWorker } from "./support/worker";
import type { TestWorker } from "./support/worker";

const HOUR = 60 * 60_000;
const NOW = Date.UTC(2027, 0, 4, 12);
/** 19h de Brasília. */
const SEVEN_PM = Date.UTC(2027, 0, 6, 22);

let server: TestWorker;
let db: Db;
let seed: Seed;

beforeAll(async () => {
  server = await startWorker();
  db = createDb(server.env.DB);
}, 60_000);

afterAll(() => server.close());

beforeEach(async () => {
  await db.delete(bookings);
  await db.delete(recurringBookings);
  seed = await seedArena(db);
});

const request = (data: Partial<NewBooking> = {}): NewBooking => ({
  arenaId: seed.arenaId,
  courtId: seed.courtId,
  startsAt: SEVEN_PM,
  durationMinutes: 60,
  status: "solicitada",
  origin: "online",
  customerName: "Cliente",
  customerPhone: "+5511912345678",
  note: null,
  priceCents: 12_000,
  expiresAt: NOW + HOUR,
  requestId: crypto.randomUUID(),
  ...data,
});

async function occupy(data?: Partial<NewBooking>, now = NOW) {
  const result = await occupySlots(db, request(data), now);
  if (!result.ok) throw new Error(result.code);
  return result.booking;
}

const statusOf = async (id: string) =>
  (await db.select().from(bookings).where(eq(bookings.id, id)).get())?.status;

/** Cada reserva que segura horário tem exatamente os seus blocos, e não sobra nenhum. */
async function expectConsistent() {
  const expected = (await db.select().from(bookings))
    .filter(({ status }) => occupiesCourt(status))
    .flatMap(({ id, courtId, startsAt, endsAt }) =>
      bookingBlocks(startsAt, (endsAt - startsAt) / 60_000).map(
        (block) => `${courtId} ${block} ${id}`,
      ),
    );
  const actual = (await db.select().from(bookingSlots)).map(
    (slot) => `${slot.courtId} ${slot.startsAt} ${slot.bookingId}`,
  );
  expect(actual.sort()).toEqual(expected.sort());
}

describe("disputa pelo mesmo horário", () => {
  it("entre 50 pedidos simultâneos, um entra e os outros recebem slot_taken", async () => {
    const results = await Promise.all(
      Array.from({ length: 50 }, () => occupySlots(db, request(), NOW)),
    );
    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    expect(results.filter(({ ok }) => !ok)).toEqual(
      Array(49).fill({ ok: false, code: "slot_taken" }),
    );
    expect(await db.select().from(bookings)).toHaveLength(1);
    await expectConsistent();
  });

  it("vale também para pedidos que só coincidem em parte", async () => {
    // Todos passam pelo bloco das 19:30, então só um pode entrar.
    const overlapping = [
      { startsAt: SEVEN_PM, durationMinutes: 60 },
      { startsAt: SEVEN_PM + HOUR / 2, durationMinutes: 30 },
      { startsAt: SEVEN_PM + HOUR / 2, durationMinutes: 180 },
      { startsAt: SEVEN_PM - HOUR, durationMinutes: 120 },
      { startsAt: SEVEN_PM - 2 * HOUR, durationMinutes: 24 * 60 },
    ];
    for (let round = 0; round < 5; round++) {
      await db.delete(bookings);
      const results = await Promise.all(
        Array.from({ length: 30 }, (_, i) =>
          occupySlots(db, request(overlapping[(i + round) % overlapping.length]), NOW),
        ),
      );
      expect(results.filter(({ ok }) => ok)).toHaveLength(1);
      expect(await db.select().from(bookings)).toHaveLength(1);
      await expectConsistent();
    }
  });

  it("não atrapalha horário colado nem outra quadra", async () => {
    const results = await Promise.all([
      occupySlots(db, request(), NOW),
      occupySlots(db, request({ startsAt: SEVEN_PM + HOUR }), NOW),
      occupySlots(db, request({ startsAt: SEVEN_PM - HOUR }), NOW),
      occupySlots(db, request({ courtId: seed.otherCourtId }), NOW),
    ]);
    expect(results.every(({ ok }) => ok)).toBe(true);
    await expectConsistent();
  });
});

describe("pedido vencido", () => {
  it("solta a reserva inteira para quem chega, mesmo coincidindo só em parte", async () => {
    const overdue = await occupy({ durationMinutes: 120, expiresAt: NOW });
    const winner = await occupy({ startsAt: SEVEN_PM + HOUR, durationMinutes: 120 });

    expect(await statusOf(overdue.id)).toBe("expirada");
    expect(await statusOf(winner.id)).toBe("solicitada");
    await expectConsistent();
    // 19h ficou livre de verdade, e não presa ao pedido vencido.
    await occupy();
    await expectConsistent();
  });

  it("na disputa pelo horário vencido, um só entra", async () => {
    await occupy({ expiresAt: NOW });
    const results = await Promise.all(
      Array.from({ length: 30 }, () => occupySlots(db, request(), NOW)),
    );
    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    await expectConsistent();
  });

  it("não solta pedido no prazo, sem prazo ou já confirmado", async () => {
    await occupy({ expiresAt: NOW + 1 });
    await occupy({ startsAt: SEVEN_PM + HOUR, expiresAt: null });
    const { id } = await occupy({ startsAt: SEVEN_PM + 2 * HOUR });
    await confirmBooking(db, id, NOW);

    const muchLater = { ok: false, code: "slot_taken" };
    expect(await occupySlots(db, request(), NOW)).toEqual(muchLater);
    for (const hours of [1, 2]) {
      const startsAt = SEVEN_PM + hours * HOUR;
      expect(await occupySlots(db, request({ startsAt }), NOW + 5 * HOUR)).toEqual(muchLater);
    }
  });
});

describe("envio repetido", () => {
  it("com a mesma requestId, devolve a mesma reserva", async () => {
    const same = request();
    const results = await Promise.all(
      Array.from({ length: 20 }, () => occupySlots(db, same, NOW)),
    );
    const tokens = results.map((result) => (result.ok ? result.booking.token : result.code));
    expect(new Set(tokens).size).toBe(1);
    expect(results.filter((result) => result.ok && !result.replayed)).toHaveLength(1);
    await expectConsistent();
  });

  it("com a mesma requestId e outro horário, avisa em vez de duplicar", async () => {
    const { requestId } = await occupy();
    expect(
      await occupySlots(db, request({ requestId: requestId!, startsAt: SEVEN_PM + HOUR }), NOW),
    ).toEqual({ ok: false, code: "request_id_reused" });
    expect(await db.select().from(bookings)).toHaveLength(1);
  });

  it("a requestId de uma arena não alcança a de outra", async () => {
    const mine = await occupy();
    const other = await seedArena(db);
    const result = await occupySlots(
      db,
      request({ arenaId: other.arenaId, courtId: other.courtId, requestId: mine.requestId! }),
      NOW,
    );
    expect(result).toMatchObject({ ok: true, replayed: false });
  });
});

describe("limite de pedidos sem resposta", () => {
  const phoneOf = (i: number) => `+55119${String(i).padStart(8, "0")}`;
  const hour = (i: number) => ({ startsAt: SEVEN_PM + i * HOUR });
  /** `count` pedidos em horários seguidos, um telefone por pedido se `phones` for verdadeiro. */
  const fill = async (count: number, data: Partial<NewBooking> = {}, phones = false) => {
    const made = [];
    for (let i = 0; i < count; i++) {
      made.push(await occupy({ ...hour(i), ...(phones && { customerPhone: phoneOf(i) }), ...data }));
    }
    return made;
  };
  const refused = (reached: ReachedLimit) => ({ ok: false, code: "too_many_pending", reached });
  const saved = async () => (await db.select().from(bookings)).length;

  it("o telefone para no limite da arena, sem gravar nada, e outro telefone segue", async () => {
    await fill(MAX_PENDING.phoneInArena);
    expect(await occupySlots(db, request(hour(10)), NOW)).toEqual(refused("phone"));
    expect(await saved()).toBe(MAX_PENDING.phoneInArena);
    await expectConsistent();
    await occupy({ ...hour(10), customerPhone: phoneOf(1) });
  });

  it("o telefone para no limite somado de todas as arenas", async () => {
    await fill(MAX_PENDING.phoneInArena);
    const second = await seedArena(db);
    await fill(MAX_PENDING.phone - MAX_PENDING.phoneInArena, second);
    const third = await seedArena(db);
    for (const { arenaId, courtId } of [second, third]) {
      const data = { arenaId, courtId, ...hour(10) };
      expect(await occupySlots(db, request(data), NOW)).toEqual(refused("phone"));
      await occupy({ ...data, customerPhone: phoneOf(1) });
    }
  });

  it("a arena para no limite dela, menos para o dono, e as outras seguem", async () => {
    await fill(MAX_PENDING.arena, {}, true);
    const next = { ...hour(50), customerPhone: phoneOf(99) };
    expect(await occupySlots(db, request(next), NOW)).toEqual(refused("arena"));
    await occupy({ ...next, status: "confirmada", origin: "manual", expiresAt: null });
    const { arenaId, courtId } = await seedArena(db);
    await occupy({ ...next, arenaId, courtId });
    await expectConsistent();
  });

  it.each<[string, (id: string) => Promise<unknown>, number]>([
    ["confirmado", (id) => confirmBooking(db, id, NOW), NOW],
    ["recusado", (id) => releaseSlots(db, [id], "recusada", NOW), NOW],
    ["cancelado", (id) => releaseSlots(db, [id], "cancelada", NOW), NOW],
    ["vencido", async () => {}, NOW + HOUR],
  ])("pedido %s abre vaga", async (_case, settle, later) => {
    const [first] = await fill(MAX_PENDING.phoneInArena);
    expect(await occupySlots(db, request(hour(10)), NOW)).toEqual(refused("phone"));
    await settle(first!.id);
    expect(await occupySlots(db, request(hour(10)), later)).toMatchObject({ ok: true });
  });

  it("vence no instante do prazo, nem antes nem depois", async () => {
    await fill(MAX_PENDING.phoneInArena);
    const at = (now: number) =>
      occupySlots(db, request({ ...hour(10), expiresAt: now + HOUR }), now);
    expect(await at(NOW + HOUR - 1)).toEqual(refused("phone"));
    expect(await at(NOW + HOUR)).toMatchObject({ ok: true });
  });

  it("pedidos simultâneos não passam juntos pela última vaga", async () => {
    const samePhone = await Promise.all(
      Array.from({ length: 20 }, (_, i) => occupySlots(db, request(hour(i)), NOW)),
    );
    expect(samePhone.filter(({ ok }) => ok)).toHaveLength(MAX_PENDING.phoneInArena);
    expect(samePhone.filter(({ ok }) => !ok)).toEqual(
      Array(20 - MAX_PENDING.phoneInArena).fill(refused("phone")),
    );
    await expectConsistent();

    await db.delete(bookings);
    const sameArena = await Promise.all(
      Array.from({ length: MAX_PENDING.arena + 10 }, (_, i) =>
        occupySlots(db, request({ ...hour(i), customerPhone: phoneOf(i) }), NOW),
      ),
    );
    expect(sameArena.filter(({ ok }) => ok)).toHaveLength(MAX_PENDING.arena);
    expect(await saved()).toBe(MAX_PENDING.arena);
    await expectConsistent();
  });

  it("envio repetido no limite devolve a reserva que já existe e não ocupa vaga", async () => {
    const same = request(hour(0));
    const first = await occupySlots(db, same, NOW);
    for (let i = 1; i < MAX_PENDING.phoneInArena; i++) {
      expect(await occupySlots(db, same, NOW)).toMatchObject({ ok: true, replayed: true });
      await occupy(hour(i));
    }
    expect(await occupySlots(db, same, NOW)).toEqual({ ...first, replayed: true });
    expect(await occupySlots(db, request(hour(10)), NOW)).toEqual(refused("phone"));
  });

  it("pedir e cancelar sem parar esbarra no limite do dia, só nessa arena", async () => {
    for (let i = 0; i < MAX_PER_DAY.phoneInArena; i++) {
      const { id } = await occupy({}, NOW + i);
      await releaseSlots(db, [id], "cancelada", NOW + i);
    }
    expect(await occupySlots(db, request(), NOW + 12)).toEqual(refused("phoneToday"));
    expect(await saved()).toBe(MAX_PER_DAY.phoneInArena);
    await occupy({ customerPhone: phoneOf(1) }, NOW + 12);
    const { arenaId, courtId } = await seedArena(db);
    await occupy({ arenaId, courtId }, NOW + 12);

    // O primeiro sai da conta 24 horas depois, e abre uma vaga só.
    const tomorrow = (i: number) => ({ ...hour(i), expiresAt: NOW + 30 * HOUR });
    expect(await occupySlots(db, request(tomorrow(5)), NOW + 24 * HOUR - 1)).toEqual(
      refused("phoneToday"),
    );
    await occupy(tomorrow(5), NOW + 24 * HOUR);
    expect(await occupySlots(db, request(tomorrow(6)), NOW + 24 * HOUR)).toEqual(
      refused("phoneToday"),
    );
  });

  it("trocar de telefone para no limite do dia da arena, menos para o dono", async () => {
    for (let i = 0; i < MAX_PER_DAY.arena; i++) {
      const { id } = await occupy({ customerPhone: phoneOf(i) });
      await releaseSlots(db, [id], "cancelada", NOW);
    }
    const next = { customerPhone: phoneOf(999) };
    expect(await occupySlots(db, request(next), NOW)).toEqual(refused("arenaToday"));
    await occupy({ ...next, status: "confirmada", origin: "manual", expiresAt: null });
    const { arenaId, courtId } = await seedArena(db);
    await occupy({ ...next, arenaId, courtId });
  });

  it("não lê as reservas antigas, para um pedido não ficar mais caro com o tempo", async () => {
    const old = { status: "confirmada", origin: "manual", expiresAt: null } as const;
    const overdue = { expiresAt: NOW };
    const readBy = async (startsAt: number) => {
      let rows = 0;
      const counting = {
        prepare: (query: string) => server.env.DB.prepare(query),
        async batch(statements: D1PreparedStatement[]) {
          const results = await server.env.DB.batch(statements);
          for (const { meta } of results) rows += meta.rows_read;
          return results;
        },
      } as unknown as D1Database;
      const result = await occupySlots(createDb(counting), request({ startsAt }), NOW);
      expect(result.ok).toBe(true);
      return rows;
    };
    const before = await readBy(SEVEN_PM - 5 * HOUR);
    for (let i = 0; i < 30; i++) {
      const data = { ...hour(i), ...(i % 2 ? old : overdue), customerPhone: phoneOf(i) };
      await occupy(data, NOW - 24 * HOUR);
    }
    expect(await readBy(SEVEN_PM - 7 * HOUR)).toBeLessThan(before + 10);
  });
});

it("recusa quadra de outra arena sem gravar nada", async () => {
  const other = await seedArena(db);
  await expect(occupySlots(db, request({ courtId: other.courtId }), NOW)).rejects.toThrow();
  expect(await db.select().from(bookings)).toEqual([]);
  expect(await db.select().from(bookingSlots)).toEqual([]);
});

describe("liberar", () => {
  it.each(["recusada", "cancelada"] as const)("%s solta o horário", async (to) => {
    const { id } = await occupy();
    expect(await releaseSlots(db, [id], to, NOW)).toEqual([id]);
    expect(await statusOf(id)).toBe(to);
    await expectConsistent();
    await occupy();
  });

  it("repetir não muda nada, nem solta o horário de quem veio depois", async () => {
    const first = await occupy();
    await releaseSlots(db, [first.id], "cancelada", NOW);
    const second = await occupy();

    expect(await releaseSlots(db, [first.id], "recusada", NOW)).toEqual([]);
    expect(await statusOf(first.id)).toBe("cancelada");
    expect(await statusOf(second.id)).toBe("solicitada");
    await expectConsistent();
  });

  it("não mexe em reserva concluída, e recusa só vale para pedido", async () => {
    const { id } = await occupy({ status: "confirmada", expiresAt: null });
    expect(await releaseSlots(db, [id], "recusada", NOW)).toEqual([]);
    await db.update(bookings).set({ status: "concluida" }).where(eq(bookings.id, id));
    expect(await releaseSlots(db, [id], "cancelada", NOW)).toEqual([]);
    await expectConsistent();
  });

  it("entre cancelar, confirmar e pedir ao mesmo tempo, o banco continua coerente", async () => {
    for (let round = 0; round < 10; round++) {
      await db.delete(bookings);
      const { id } = await occupy();
      await Promise.all([
        confirmBooking(db, id, NOW),
        releaseSlots(db, [id], "cancelada", NOW),
        occupySlots(db, request(), NOW),
      ]);
      expect(await statusOf(id)).toBe("cancelada");
      await expectConsistent();
    }
  });
});

describe("confirmar", () => {
  it("confirma no prazo, e de novo sem erro", async () => {
    const { id } = await occupy();
    for (let i = 0; i < 2; i++) {
      expect(await confirmBooking(db, id, NOW)).toMatchObject({
        ok: true,
        booking: { id, status: "confirmada" },
      });
    }
    await expectConsistent();
  });

  it("recusa pedido vencido, cancelado ou inexistente", async () => {
    const { id } = await occupy({ expiresAt: NOW });
    const expired = { ok: false, code: "request_expired" };
    expect(await confirmBooking(db, id, NOW)).toEqual(expired);
    await occupy(); // toma o horário e marca o anterior como `expirada`
    expect(await confirmBooking(db, id, NOW)).toEqual(expired);

    const cancelled = await occupy({ startsAt: SEVEN_PM + HOUR });
    await releaseSlots(db, [cancelled.id], "cancelada", NOW);
    expect(await confirmBooking(db, cancelled.id, NOW)).toEqual({
      ok: false,
      code: "invalid_transition",
    });
    expect(await confirmBooking(db, "nao-existe", NOW)).toEqual({
      ok: false,
      code: "not_found",
    });
  });
});

describe("horário fixo", () => {
  const WEEK = 7 * 24 * HOUR;
  const recurring = () => ({
    arenaId: seed.arenaId,
    courtId: seed.courtId,
    requestId: crypto.randomUUID(),
    weekday: 3 as const,
    time: "19:00",
    durationMinutes: 120,
    from: "2027-01-06",
    until: "2028-01-06",
    customerName: "Racha da quarta",
    customerPhone: null,
    note: null,
  });
  const year = Array.from({ length: 53 }, (_, i) => ({
    startsAt: SEVEN_PM + i * WEEK,
    priceCents: 24_000,
  }));

  it("ocupa um ano de uma vez, e o envio repetido não duplica", async () => {
    const data = recurring();
    const first = await occupyRecurringSlots(db, data, year, NOW);
    expect(first).toMatchObject({ ok: true, replayed: false });
    expect(await occupyRecurringSlots(db, data, year, NOW)).toEqual({ ...first, replayed: true });

    const rows = await db.select().from(bookings);
    expect(rows).toHaveLength(53);
    expect(new Set(rows.map(({ token }) => token)).size).toBe(53);
    expect(rows.every(({ status, origin }) => status === "confirmada" && origin === "fixo")).toBe(
      true,
    );
    await expectConsistent();
  });

  it("é tudo ou nada: uma data ocupada impede todas", async () => {
    const taken = await occupy({ startsAt: SEVEN_PM + 30 * WEEK + HOUR });
    expect(await occupyRecurringSlots(db, recurring(), year, NOW)).toEqual({
      ok: false,
      code: "slot_taken",
    });
    expect((await db.select().from(bookings)).map(({ id }) => id)).toEqual([taken.id]);
    expect(await db.select().from(recurringBookings)).toEqual([]);
    await expectConsistent();
  });

  it("criar e excluir sem parar esbarra no limite do dia, só nessa arena", async () => {
    const [first] = year;
    const create = (data = recurring(), now = NOW) => occupyRecurringSlots(db, data, [first!], now);
    const repeated = recurring();
    for (let i = 0; i < MAX_PER_DAY.recurring; i++) {
      expect(await create(i === 0 ? repeated : undefined)).toMatchObject({ ok: true });
      const active = await db.select().from(bookings).where(eq(bookings.status, "confirmada"));
      await releaseSlots(db, active.map(({ id }) => id), "cancelada", NOW);
    }
    const refused = { ok: false, code: "limit_reached" };
    expect(await create()).toEqual(refused);
    expect(await db.select().from(bookings)).toHaveLength(MAX_PER_DAY.recurring);
    // Quem repete por causa da rede ainda recebe o que criou.
    expect(await create(repeated)).toMatchObject({ ok: true, replayed: true });

    const { arenaId, courtId } = await seedArena(db);
    expect(await create({ ...recurring(), arenaId, courtId })).toMatchObject({ ok: true });
    expect(await create(recurring(), NOW + 24 * HOUR - 1)).toEqual(refused);
    expect(await create(recurring(), NOW + 24 * HOUR)).toMatchObject({ ok: true });
  });

  it("criações simultâneas não passam juntas pela última vaga do dia", async () => {
    const results = await Promise.all(
      Array.from({ length: MAX_PER_DAY.recurring + 5 }, (_, i) =>
        occupyRecurringSlots(
          db,
          recurring(),
          [{ startsAt: SEVEN_PM + i * WEEK, priceCents: 1 }],
          NOW,
        ),
      ),
    );
    expect(results.filter(({ ok }) => ok)).toHaveLength(MAX_PER_DAY.recurring);
    await expectConsistent();
  });

  it("solta várias datas em uma chamada", async () => {
    await occupyRecurringSlots(db, recurring(), year, NOW);
    const ids = (await db.select({ id: bookings.id }).from(bookings)).map(({ id }) => id);
    expect((await releaseSlots(db, ids, "cancelada", NOW)).sort()).toEqual(ids.sort());
    expect(await db.select().from(bookingSlots)).toEqual([]);
  });
});

describe("ocupação para calcular horários livres", () => {
  const evening = { startsAt: SEVEN_PM, endsAt: SEVEN_PM + 4 * HOUR };

  it("traz o que cruza o período, sem dados de quem reservou", async () => {
    const before = await occupy({ startsAt: SEVEN_PM - HOUR, durationMinutes: 90 });
    const inside = await occupy({ startsAt: SEVEN_PM + HOUR });
    await occupy({ startsAt: SEVEN_PM + 4 * HOUR }); // começa quando o período acaba
    await occupy({ startsAt: SEVEN_PM - 2 * HOUR }); // termina antes
    await occupy({ courtId: seed.otherCourtId, customerPhone: "+5511900000000" });

    expect(await busyIntervals(db, [seed.courtId], evening, NOW)).toEqual(
      [before, inside].map(({ id, courtId, startsAt, endsAt }) => ({
        bookingId: id,
        courtId,
        startsAt,
        endsAt,
      })),
    );
  });

  it("ignora pedido vencido e reserva cancelada", async () => {
    await occupy({ expiresAt: NOW });
    const cancelled = await occupy({ startsAt: SEVEN_PM + HOUR });
    await releaseSlots(db, [cancelled.id], "cancelada", NOW);
    const { id } = await occupy({ startsAt: SEVEN_PM + 2 * HOUR, expiresAt: NOW + 1 });

    const busy = await busyIntervals(db, [seed.courtId], evening, NOW);
    expect(busy.map(({ bookingId }) => bookingId)).toEqual([id]);
  });
});
