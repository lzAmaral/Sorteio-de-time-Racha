import { createDb, newId, selectRows } from "@racha/db";
import type { Db } from "@racha/db";
import {
  bookingSlots,
  entitlements,
  openingHours,
  priceRules,
  purchases,
  webhookEvents,
} from "@racha/db/schema";
import { afterAll, beforeAll, expect, it } from "vitest";
import { arenaPaidUntil } from "../src/modules/billing";
import { occupySlots } from "../src/modules/bookings/slots";
import { seedArena } from "./support/seed";
import type { Seed } from "./support/seed";
import { startWorker } from "./support/worker";
import type { TestWorker } from "./support/worker";

/** Garantias que o próprio banco dá, mesmo que o código erre. */
let server: TestWorker;
let db: Db;
let seed: Seed;

const DAY = 24 * 60 * 60_000;
const NOW = Date.UTC(2027, 0, 4, 12);

beforeAll(async () => {
  server = await startWorker();
  db = createDb(server.env.DB);
  seed = await seedArena(db);
}, 60_000);

afterAll(() => server.close());

const insertPurchase = async () => {
  const id = newId();
  await db.insert(purchases).values({
    id,
    arenaId: seed.arenaId,
    requestId: crypto.randomUUID(),
    plan: "mensal",
    months: 1,
    amountCents: 9_700,
    status: "paga",
  });
  return id;
};

const reason = async (query: Promise<unknown>) => {
  try {
    await query;
    return "gravou";
  } catch (error) {
    return String((error as Error).cause);
  }
};

it("um bloco de horário só pode ter uma reserva, e sempre na grade", async () => {
  const startsAt = Date.UTC(2027, 0, 6, 22);
  const result = await occupySlots(
    db,
    {
      arenaId: seed.arenaId,
      courtId: seed.courtId,
      startsAt,
      durationMinutes: 60,
      status: "confirmada",
      origin: "manual",
      customerName: "Cliente",
      customerPhone: null,
      note: null,
      priceCents: 0,
      expiresAt: null,
      requestId: crypto.randomUUID(),
    },
    NOW,
  );
  if (!result.ok) throw new Error(result.code);
  const slot = { courtId: seed.courtId, startsAt, bookingId: result.booking.id };

  expect(await reason(db.insert(bookingSlots).values(slot))).toContain(
    "UNIQUE constraint failed: booking_slots.court_id, booking_slots.starts_at",
  );
  expect(
    await reason(db.insert(bookingSlots).values({ ...slot, startsAt: startsAt + 15 * 60_000 })),
  ).toContain("CHECK constraint failed: booking_slots_grid");
});

it("uma compra libera no máximo um período", async () => {
  const purchaseId = await insertPurchase();
  const period = { arenaId: seed.arenaId, purchaseId, startsAt: NOW, endsAt: NOW + 30 * DAY };
  await db.insert(entitlements).values(period);
  expect(
    await reason(db.insert(entitlements).values({ ...period, startsAt: NOW + 30 * DAY, endsAt: NOW + 60 * DAY })),
  ).toContain("UNIQUE constraint failed: entitlements.purchase_id");

  // Duas compras não podem cobrir o mesmo prazo: o cliente pagaria duas vezes por ele.
  expect(
    await reason(db.insert(entitlements).values({ ...period, purchaseId: await insertPurchase() })),
  ).toContain("UNIQUE constraint failed: entitlements.arena_id, entitlements.starts_at");
});

it("o fim do período pago é o do último, com liberação manual inclusive", async () => {
  const other = await seedArena(db);
  expect(await arenaPaidUntil(db, other.arenaId)).toBeNull();
  await db.insert(entitlements).values([
    { arenaId: other.arenaId, startsAt: NOW + 30 * DAY, endsAt: NOW + 60 * DAY },
    { arenaId: other.arenaId, startsAt: NOW, endsAt: NOW + 30 * DAY },
  ]);
  expect(await arenaPaidUntil(db, other.arenaId)).toBe(NOW + 60 * DAY);
});

it("a mesma entrega de webhook só entra uma vez", async () => {
  const delivery = { id: "log_1", event: "transparent.completed", receivedAt: NOW };
  await db.insert(webhookEvents).values(delivery);
  expect(await reason(db.insert(webhookEvents).values(delivery))).toContain(
    "UNIQUE constraint failed: webhook_events.id",
  );
});

it("selectRows grava lista maior que o limite de parâmetros do D1, ou vazia", async () => {
  const rules = Array.from({ length: 42 }, (_, i) => ({
    courtId: seed.courtId,
    weekday: (i % 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6,
    start: `${String(8 + Math.floor(i / 7)).padStart(2, "0")}:00`,
    end: `${String(9 + Math.floor(i / 7)).padStart(2, "0")}:00`,
    centsPerHour: 10_000 + i,
  }));
  await db.batch([
    db.insert(priceRules).select(selectRows(priceRules, rules)),
    db.insert(openingHours).select(selectRows(openingHours, [])),
  ]);
  const saved = await db.select().from(priceRules);
  expect(saved.sort((a, b) => a.centsPerHour - b.centsPerHour)).toEqual(rules);
  expect(await db.select().from(openingHours)).toEqual([]);
});
