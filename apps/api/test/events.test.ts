import { createDb, newId } from "@racha/db";
import type { Db } from "@racha/db";
import { usageEvents } from "@racha/db/schema";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src";
import { MAX_CLIENT_EVENTS_PER_HOUR, recordEvent } from "../src/modules/events";
import { startWorker } from "./support/worker";
import type { TestWorker } from "./support/worker";

let server: TestWorker;
let db: Db;

beforeAll(async () => {
  server = await startWorker();
  db = createDb(server.env.DB);
}, 60_000);

afterAll(() => server.close());
beforeEach(async () => void (await db.delete(usageEvents)));
afterEach(() => void vi.restoreAllMocks());

const saved = () => db.select().from(usageEvents);

describe("POST /api/events", () => {
  const event = () => ({
    requestId: crypto.randomUUID() as string,
    name: "oferta_vista",
    origin: "whatsapp",
  });
  const send = async (body: object) => {
    const response = await app.request(
      "/api/events",
      { method: "POST", body: JSON.stringify(body) },
      server.env,
    );
    return { status: response.status, body: await response.json() };
  };
  const received = { status: 200, body: { received: true } };

  it("grava o evento só com nome, origem e hora", async () => {
    const before = Date.now();
    const input = event();
    expect(await send(input)).toEqual(received);
    const [row, ...others] = await saved();
    expect(others).toEqual([]);
    expect(row).toEqual({
      id: input.requestId,
      name: "oferta_vista",
      origin: "whatsapp",
      arenaId: null,
      createdAt: expect.any(Number),
    });
    expect(row!.createdAt).toBeGreaterThanOrEqual(before);
  });

  it("repetir o mesmo requestId, em sequência ou junto, não duplica nem dá erro", async () => {
    const input = event();
    expect(await send(input)).toEqual(received);
    const repeated = await Promise.all([send(input), send(input), send(input)]);
    expect(repeated).toEqual([received, received, received]);
    expect(await saved()).toHaveLength(1);
  });

  it.each([
    ["campo extra", { customerPhone: "11 91234-5678" }],
    ["origem fora da lista", { origin: "https://exemplo.test/?nome=fulano" }],
    ["sem origem", { origin: undefined }],
    ["evento que só o servidor registra", { name: "mensalidade_paga" }],
    ["requestId que não é UUID", { requestId: "1" }],
  ])("recusa %s, sem gravar", async (_case, change) => {
    const { status, body } = await send({ ...event(), ...change });
    expect(status).toBe(400);
    expect(body).toMatchObject({ error: { code: "invalid_input" } });
    expect(await saved()).toEqual([]);
  });
});

describe("teto por hora", () => {
  const HOUR = 60 * 60_000;
  const NOW = Date.UTC(2027, 0, 5, 12);
  const send = (id: string = crypto.randomUUID()) =>
    app.request(
      "/api/events",
      {
        method: "POST",
        body: JSON.stringify({ requestId: id, name: "oferta_vista", origin: "direto" }),
      },
      server.env,
    );
  const count = async (name = "oferta_vista") =>
    (await saved()).filter((row) => row.name === name).length;

  it("acima dele, a visita não é gravada e a tela não recebe erro; na hora seguinte, volta", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    try {
      await server.env.DB.prepare(
        `with recursive n(i) as (select 1 union all select i + 1 from n where i < ?1)
          insert into usage_events (id, name, origin, created_at)
          select 'e' || i, 'oferta_vista', 'direto', ?2 from n`,
      )
        .bind(MAX_CLIENT_EVENTS_PER_HOUR - 1, NOW)
        .run();
      const statuses = (await Promise.all(Array.from({ length: 10 }, () => send()))).map(
        ({ status }) => status,
      );
      expect(statuses).toEqual(Array(10).fill(200));
      expect(await count()).toBe(MAX_CLIENT_EVENTS_PER_HOUR);

      // O que o servidor registra não tem teto: conta venda e reserva de verdade.
      await recordEvent(db, { name: "reserva_pedida", arenaId: newId() }, NOW);
      expect(await count("reserva_pedida")).toBe(1);

      vi.setSystemTime(NOW + HOUR);
      await send();
      expect(await count()).toBe(MAX_CLIENT_EVENTS_PER_HOUR + 1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("recordEvent", () => {
  const NOW = Date.UTC(2027, 0, 5, 12);

  it("grava o evento do servidor, com origem quando houver", async () => {
    const arenaId = newId();
    await recordEvent(db, { name: "quadra_criada", arenaId }, NOW);
    await recordEvent(db, { name: "reserva_pedida", arenaId, origin: "google" }, NOW + 1);
    const base = { id: expect.stringMatching(/^[0-9a-z]{25}$/), arenaId };
    expect((await saved()).sort((a, b) => a.createdAt - b.createdAt)).toEqual([
      { ...base, name: "quadra_criada", origin: null, createdAt: NOW },
      { ...base, name: "reserva_pedida", origin: "google", createdAt: NOW + 1 },
    ]);
  });

  it("falha do banco não chega a quem chamou, só ao log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const event = { name: "mensalidade_paga", arenaId: newId() } as const;
    await server.env.DB.prepare("ALTER TABLE usage_events RENAME TO fora_do_ar").run();
    try {
      await expect(recordEvent(db, event, NOW)).resolves.toBeUndefined();
    } finally {
      await server.env.DB.prepare("ALTER TABLE fora_do_ar RENAME TO usage_events").run();
    }
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls.flat().join(" ")).toContain("no such table: usage_events");

    // Também quando o próprio acesso ao banco lança na hora.
    await expect(recordEvent(createDb({} as D1Database), event, NOW)).resolves.toBeUndefined();
    expect(await saved()).toEqual([]);
  });
});
