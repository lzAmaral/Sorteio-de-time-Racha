import type { Account, Purchase } from "@racha/contracts";
import { utcToLocal } from "@racha/core";
import { createDb } from "@racha/db";
import type { Db } from "@racha/db";
import { entitlements, purchases, usageEvents, webhookEvents } from "@racha/db/schema";
import { eq } from "drizzle-orm";
import { inspect } from "node:util";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import type { Bindings } from "../src/env";
import { arenaPaidUntil, recoverPendingPayments } from "../src/modules/billing";
import { revokePeriod } from "../src/modules/billing/entitlements";
import { MAX_PENDING_PURCHASES } from "../src/modules/billing/purchases";
import { delivery, fakeAbacatePay, PAYER, SECRETS, signed } from "./support/abacatepay";
import { seedArena } from "./support/seed";
import type { Seed } from "./support/seed";
import { startWorker } from "./support/worker";
import type { TestWorker } from "./support/worker";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** 05/01/2027, 10h em Brasília. */
const NOW = Date.UTC(2027, 0, 5, 13);

let server: TestWorker;
let db: Db;
let env: Bindings;
let mine: Seed;
let abacate: ReturnType<typeof fakeAbacatePay>;
let logs: unknown[][];

beforeAll(async () => {
  server = await startWorker({ vars: SECRETS });
  db = createDb(server.env.DB);
  env = { ...SECRETS, DB: server.env.DB } as Bindings;
}, 60_000);

afterAll(() => server.close());

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  abacate = fakeAbacatePay();
  vi.stubGlobal("fetch", abacate.fetch);
  logs = [];
  for (const method of ["log", "info", "warn", "error"] as const) {
    vi.spyOn(console, method).mockImplementation((...args) => void logs.push(args));
  }
  await db.delete(webhookEvents);
  await db.delete(entitlements);
  await db.delete(purchases);
  mine = await seedArena(db);
});

afterEach(() => {
  // Vale para todos os testes: segredo, dado de quem pagou e código Pix nunca vão para o log.
  const logged = inspect(logs, { depth: 9 });
  for (const secret of [...Object.values(SECRETS), ...Object.values(PAYER), "000201-"]) {
    expect(logged).not.toContain(secret);
  }
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const logged = () => inspect(logs, { depth: 9 });
const wait = (ms: number) => vi.setSystemTime(Date.now() + ms);

const as = (account: Account | null) => createApp({ currentAccount: async () => account });
const json = async (response: Response) => ({
  status: response.status,
  body: (await response.json()) as any,
});

const order = (data: object = {}) => ({
  requestId: crypto.randomUUID() as string,
  arenaId: mine.arenaId,
  plan: "mensal",
  ...data,
});

const post = async (body: object, { account = mine.owner, bindings = env } = {}) =>
  json(
    await as(account).request(
      "/api/billing/purchases",
      { method: "POST", body: JSON.stringify(body) },
      bindings,
    ),
  );

/** Compra criada, com a cobrança dela na AbacatePay simulada. */
async function buy(data: object = {}, account = mine.owner) {
  const { status, body } = await post(order(data), { account });
  expect(status).toBe(201);
  return { purchase: body as Purchase, charge: abacate.chargeOf(body.id) };
}

const get = async (id: string, account = mine.owner, bindings = env) =>
  json(await as(account).request(`/api/billing/purchases/${id}`, {}, bindings));

const deliver = async (init: RequestInit, { query = "", bindings = env } = {}) =>
  json(await as(null).request(`/api/billing/webhook${query}`, init, bindings));

const notify = (...args: Parameters<typeof delivery>) =>
  deliver(signed(JSON.stringify(delivery(...args))));

const received = { status: 200, body: { received: true } };
const stored = async (id: string) =>
  (await db.select().from(purchases).where(eq(purchases.id, id)).get())!;
const periods = (arenaId = mine.arenaId) =>
  db
    .select()
    .from(entitlements)
    .where(eq(entitlements.arenaId, arenaId))
    .orderBy(entitlements.startsAt);
const events = () => db.select().from(webhookEvents);

/** Prazo da quadra em dia e hora de Brasília. */
const paidUntil = async (arenaId = mine.arenaId) => {
  const end = await arenaPaidUntil(db, arenaId);
  return end === null ? null : Object.values(utcToLocal(end)).join(" ");
};

/** Derruba uma tabela durante `run`, para simular queda do banco naquele ponto. */
async function without(table: string, run: () => Promise<unknown>) {
  await breakTable(table);
  try {
    await run();
  } finally {
    await restoreTable(table);
  }
}
const breakTable = (table: string) =>
  server.env.DB.prepare(`ALTER TABLE ${table} RENAME TO fora_do_ar`).run();
const restoreTable = (table: string) =>
  server.env.DB.prepare(`ALTER TABLE fora_do_ar RENAME TO ${table}`).run();

describe("POST /api/billing/purchases", () => {
  it.each([
    ["mensal", 9_700],
    ["trimestral", 24_700],
  ])("plano %s: cobra %i centavos, definidos no servidor", async (plan, amountCents) => {
    const { purchase, charge } = await buy({ plan });
    expect(purchase).toEqual({
      id: expect.stringMatching(/^[0-9a-z]{25}$/),
      arenaId: mine.arenaId,
      plan,
      amountCents,
      status: "pendente",
      pixCode: charge.brCode,
      expiresAt: NOW + HOUR,
      paidAt: null,
      paidUntil: null,
    });
    expect(abacate.calls).toHaveLength(1);
    const { body, headers } = abacate.calls[0]!;
    expect(body).toEqual({
      method: "PIX",
      data: {
        amount: amountCents,
        expiresIn: 3600,
        externalId: purchase.id,
        description: `VaiTerRacha plano ${plan}`,
      },
    });
    expect(headers.get("authorization")).toBe(`Bearer ${SECRETS.ABACATEPAY_API_KEY}`);
  });

  it.each([{ amountCents: 100 }, { months: 12 }, { plan: "vitalicio" }])(
    "não aceita do cliente %o",
    async (extra) => {
      expect(await post(order(extra))).toMatchObject({
        status: 400,
        body: { error: { code: "invalid_input" } },
      });
      expect(abacate.calls).toEqual([]);
      expect(await db.select().from(purchases)).toEqual([]);
    },
  );

  it("a mesma requestId devolve a mesma compra, em sequência ou junto", async () => {
    const body = order();
    const together = await Promise.all(Array.from({ length: 10 }, () => post(body)));
    const [first] = together;
    expect(first!.status).toBe(201);
    for (const result of [...together, await post(body)]) expect(result).toEqual(first);
    expect(await db.select().from(purchases)).toHaveLength(1);
    expect(abacate.charges).toHaveLength(1);
  });

  it("a mesma requestId com outro plano é recusada", async () => {
    const body = order();
    await post(body);
    expect(await post({ ...body, plan: "trimestral" })).toMatchObject({
      status: 409,
      body: { error: { code: "request_id_reused" } },
    });
    expect(abacate.charges).toHaveLength(1);
  });

  it("depois de paga, a mesma requestId devolve a compra paga, sem cobrar de novo", async () => {
    const body = order();
    const { id } = (await post(body)).body;
    await notify(abacate.chargeOf(id));
    expect((await post(body)).body).toMatchObject({ id, status: "paga", pixCode: null });
    expect(abacate.count("create")).toBe(1);
  });

  it("cobrança criada lá e não gravada aqui: repetir entrega a mesma cobrança", async () => {
    const body = order();
    // O banco cai depois que a AbacatePay criou a cobrança.
    abacate.interfere(() => breakTable("purchases"));
    expect((await post(body)).status).toBe(500);
    await restoreTable("purchases");
    abacate.interfere();
    expect(await db.select().from(purchases)).toMatchObject([{ chargeId: null, pixCode: null }]);

    const { status, body: purchase } = await post(body);
    expect(status).toBe(201);
    expect(abacate.charges).toHaveLength(1);
    expect(purchase.pixCode).toBe(abacate.charges[0]!.brCode);
    expect(await db.select().from(purchases)).toHaveLength(1);
  });

  it("compra gravada aqui e cobrança não criada lá: repetir cria a cobrança", async () => {
    const body = order();
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Network connection lost.");
    });
    expect(await post(body)).toMatchObject({
      status: 502,
      body: { error: { code: "payment_provider_error" } },
    });
    vi.stubGlobal("fetch", abacate.fetch);
    expect((await post(body)).status).toBe(201);
    expect(await db.select().from(purchases)).toHaveLength(1);
    expect(abacate.charges).toHaveLength(1);
  });

  it.each<[string, () => unknown]>([
    ["resposta perdida", () => { throw new DOMException("demorou", "TimeoutError"); }],
    ["erro 500", () => abacate.refuse(500, "Internal error")],
    ["chave recusada", () => abacate.refuse(401, "Invalid or inactive API key")],
    ["limite de chamadas", () => abacate.refuse(429, "Too many requests")],
    ["resposta que não é JSON", () => new Response("<html>", { status: 502 })],
    ["resposta sem o código Pix", () => Response.json({ success: true, data: { id: "x" } })],
    [
      "cobrança com outro valor",
      () =>
        Response.json({
          success: true,
          data: {
            id: "pix_char_x",
            amount: 100,
            brCode: "000201-x",
            expiresAt: "2027-01-05T14:00:00.000Z",
          },
        }),
    ],
  ])("%s vira payment_provider_error e permite tentar de novo", async (_case, failure) => {
    const body = order();
    abacate.interfere(failure);
    expect(await post(body)).toMatchObject({
      status: 502,
      body: { error: { code: "payment_provider_error" } },
    });
    expect(logged()).toContain("AbacatePay, criar cobrança");
    abacate.interfere();
    expect((await post(body)).status).toBe(201);
    expect(abacate.charges).toHaveLength(1);
  });

  it("a chamada tem tempo limite", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const fetch = vi.fn(abacate.fetch);
    vi.stubGlobal("fetch", fetch);
    await buy();
    expect(timeout).toHaveBeenCalledWith(10_000);
    expect(fetch.mock.calls[0]![1]!.signal).toBe(timeout.mock.results[0]!.value);
  });

  it.each(Object.keys(SECRETS))("sem %s, responde erro claro e não grava nada", async (name) => {
    const bindings = { ...env, [name]: undefined };
    const { status, body } = await post(order(), { bindings });
    expect(status).toBe(502);
    expect(body.error.code).toBe("payment_provider_error");
    expect(body.error.message).toContain("ainda não está disponível");
    expect(abacate.calls).toEqual([]);
    expect(await db.select().from(purchases)).toEqual([]);
  });

  it("o dono de outra quadra recebe 404 ao comprar para esta e ao ler a compra", async () => {
    const other = await seedArena(db);
    expect((await post(order(), { account: other.owner })).status).toBe(404);
    expect(abacate.calls).toEqual([]);
    const { purchase } = await buy();
    expect(await get(purchase.id, other.owner)).toMatchObject({
      status: 404,
      body: { error: { code: "not_found" } },
    });
  });
});

describe("limite de compras esperando pagamento", () => {
  const refused = (minutes: number) => ({
    status: 429,
    body: {
      error: {
        code: "too_many_pending",
        message: `Já há códigos Pix demais esperando pagamento. Pague um deles ou tente de novo em ${minutes} min.`,
      },
    },
  });
  const fill = async () => {
    const orders = [];
    for (let i = 0; i < MAX_PENDING_PURCHASES; i++) orders.push(await buy());
    return orders;
  };

  it("no limite, não grava nem chama a AbacatePay, e outra quadra segue", async () => {
    await fill();
    wait(10 * MINUTE);
    expect(await post(order())).toEqual(refused(50));
    expect(abacate.count("create")).toBe(MAX_PENDING_PURCHASES);
    expect(await db.select().from(purchases)).toHaveLength(MAX_PENDING_PURCHASES);
    const other = await seedArena(db);
    await buy({ arenaId: other.arenaId }, other.owner);
  });

  it("diz em Retry-After quando a primeira vence, e nessa hora volta a vender", async () => {
    await buy();
    wait(5 * MINUTE);
    for (let i = 1; i < MAX_PENDING_PURCHASES; i++) await buy();
    const response = await as(mine.owner).request(
      "/api/billing/purchases",
      { method: "POST", body: JSON.stringify(order()) },
      env,
    );
    expect(response.headers.get("Retry-After")).toBe(String(55 * 60));
    wait(55 * MINUTE - 1);
    expect((await post(order())).status).toBe(429);
    wait(1);
    await buy();
  });

  it("pagar um abre a vaga", async () => {
    const [first] = await fill();
    expect((await post(order())).status).toBe(429);
    await notify(first!.charge);
    await buy();
  });

  it("compras simultâneas não passam juntas pela última vaga", async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => post(order())));
    expect(results.filter(({ status }) => status === 201)).toHaveLength(MAX_PENDING_PURCHASES);
    expect(results.filter(({ status }) => status === 429)).toHaveLength(20 - MAX_PENDING_PURCHASES);
    expect(abacate.charges).toHaveLength(MAX_PENDING_PURCHASES);
  });

  it("no limite, repetir a mesma requestId devolve a compra que já existe", async () => {
    const body = order();
    const { body: first } = await post(body);
    for (let i = 1; i < MAX_PENDING_PURCHASES; i++) await buy();
    expect(await post(body)).toEqual({ status: 201, body: first });
  });

  it("a AbacatePay fora do ar não gasta o limite do dono", async () => {
    abacate.interfere(() => abacate.refuse(500, "Internal error"));
    for (let i = 0; i < MAX_PENDING_PURCHASES; i++) {
      expect((await post(order())).status).toBe(502);
    }
    abacate.interfere();
    wait(MINUTE);
    await buy();
  });
});

describe("webhook: o que é aceito", () => {
  const paid = async () => JSON.stringify(delivery((await buy()).charge));
  const rejected = async (id: string) => {
    expect(await periods()).toEqual([]);
    expect((await stored(id)).status).toBe("pendente");
  };

  it.each<[string, Record<string, string>]>([
    ["segredo errado", { "X-Webhook-Secret": "x".repeat(38) }],
    ["segredo vazio", { "X-Webhook-Secret": "" }],
    ["começo do segredo", { "X-Webhook-Secret": SECRETS.ABACATEPAY_WEBHOOK_SECRET.slice(0, -1) }],
    ["assinatura de outro corpo", { "X-Webhook-Signature": btoa("x".repeat(32)) }],
    ["assinatura vazia", { "X-Webhook-Signature": "" }],
    ["assinatura que não é base64", { "X-Webhook-Signature": "%%%" }],
  ])("%s: 401, sem gravar nada", async (_case, headers) => {
    const { purchase, charge } = await buy();
    const init = signed(JSON.stringify(delivery(charge)));
    const result = await deliver({ ...init, headers: { ...init.headers, ...headers } });
    expect(result).toMatchObject({ status: 401, body: { error: { code: "unauthenticated" } } });
    await rejected(purchase.id);
    expect(await events()).toEqual([]);
  });

  it("sem segredo ou sem assinatura: 401", async () => {
    const body = await paid();
    for (const name of ["X-Webhook-Secret", "X-Webhook-Signature"]) {
      const init = signed(body);
      delete (init.headers as Record<string, string>)[name];
      expect((await deliver(init)).status, name).toBe(401);
    }
    expect(await periods()).toEqual([]);
  });

  it("corpo alterado depois de assinado: 401, mesmo com o segredo certo", async () => {
    const body = await paid();
    const init = signed(body);
    for (const changed of [body.replace("9700", "9701"), `${body} `]) {
      expect(changed).not.toBe(body);
      expect((await deliver({ ...init, body: changed })).status).toBe(401);
    }
    expect(await periods()).toEqual([]);
  });

  it("confere a assinatura antes de interpretar o corpo", async () => {
    const init = signed("{");
    expect((await deliver({ ...init, headers: {} })).status).toBe(401);
    expect(await deliver(init)).toMatchObject({
      status: 400,
      body: { error: { code: "invalid_input" } },
    });
  });

  it("aceita o segredo na query, como a CLI da AbacatePay encaminha", async () => {
    const init = signed(await paid());
    delete (init.headers as Record<string, string>)["X-Webhook-Secret"];
    const secret = SECRETS.ABACATEPAY_WEBHOOK_SECRET;
    expect((await deliver(init, { query: "?webhookSecret=errado" })).status).toBe(401);
    expect(await deliver(init, { query: `?webhookSecret=${secret}` })).toEqual(received);
  });

  it("recusa evento de teste em produção, e o contrário", async () => {
    const { purchase, charge } = await buy();
    const production = { ...env, ABACATEPAY_API_KEY: "abc_prod_chave-de-teste" };
    const test = signed(JSON.stringify(delivery(charge, { devMode: true })));
    const real = signed(JSON.stringify(delivery(charge, { devMode: false })));

    expect((await deliver(test, { bindings: production })).status).toBe(400);
    expect((await deliver(real)).status).toBe(400);
    await rejected(purchase.id);
    expect(await deliver(real, { bindings: production })).toEqual(received);
    expect(await periods()).toHaveLength(1);
  });

  it("valor diferente não libera, nem fica como processado", async () => {
    const { purchase, charge } = await buy({ plan: "trimestral" });
    expect((await notify({ ...charge, amount: 9_700 })).status).toBe(400);
    await rejected(purchase.id);
    expect(await events()).toMatchObject([{ chargeId: charge.id, processedAt: null }]);
    expect(logged()).toContain(purchase.id);
  });

  it("cobrança diferente da gravada na compra não libera", async () => {
    const { purchase, charge } = await buy();
    expect((await notify({ ...charge, id: "pix_char_outra" })).status).toBe(400);
    await rejected(purchase.id);
  });

  it("cobrança de uma compra com o ID da compra de outra quadra não libera nenhuma", async () => {
    const { purchase, charge } = await buy();
    const other = await seedArena(db);
    const theirs = await buy({ arenaId: other.arenaId }, other.owner);
    expect((await notify({ ...charge, externalId: theirs.purchase.id })).status).toBe(400);
    await rejected(purchase.id);
    expect(await periods(other.arenaId)).toEqual([]);
  });

  it("libera só a quadra da compra", async () => {
    const other = await seedArena(db);
    const { charge } = await buy({ arenaId: other.arenaId }, other.owner);
    expect(await notify(charge)).toEqual(received);
    expect(await periods(other.arenaId)).toHaveLength(1);
    expect(await periods()).toEqual([]);
  });

  it("responde 200 ao que não usamos: outro evento ou cobrança de outro produto", async () => {
    const { purchase, charge } = await buy();
    const checkout = { ...delivery(charge, { event: "checkout.completed" }), data: { checkout: {} } };
    expect(await deliver(signed(JSON.stringify(checkout)))).toEqual(received);
    expect(await notify(charge, { event: "payout.completed" })).toEqual(received);
    expect(await notify({ id: "pix_char_x", externalId: "pedido-1", amount: 9_700 })).toEqual(
      received,
    );
    await rejected(purchase.id);
    expect(await events()).toEqual([]);
  });

  it("sem as variáveis, responde 502 para a AbacatePay tentar de novo", async () => {
    const init = signed(await paid());
    const bindings = { ...env, ABACATEPAY_WEBHOOK_SECRET: "" };
    expect((await deliver(init, { bindings })).status).toBe(502);
    expect(await deliver(init)).toEqual(received);
  });
});

describe("webhook: liberar o período", () => {
  it("pagamento libera um período e aparece na compra", async () => {
    const { purchase, charge } = await buy();
    wait(2 * MINUTE);
    const paidAt = Date.now();
    const event = delivery(charge);
    expect(await deliver(signed(JSON.stringify(event)))).toEqual(received);

    const endsAt = Date.UTC(2027, 1, 5, 13, 2);
    expect(await periods()).toMatchObject([
      { purchaseId: purchase.id, startsAt: paidAt, endsAt },
    ]);
    expect((await get(purchase.id)).body).toEqual({
      ...purchase,
      status: "paga",
      pixCode: null,
      paidAt,
      paidUntil: endsAt,
    });
    expect(await events()).toEqual([
      {
        id: event.id,
        event: "transparent.completed",
        chargeId: charge.id,
        receivedAt: paidAt,
        processedAt: paidAt,
      },
    ]);
    expect(abacate.count("check")).toBe(0);
  });

  it("evento repetido, com o mesmo id ou reenviado com outro, não soma período", async () => {
    const { purchase, charge } = await buy();
    const event = delivery(charge);
    await deliver(signed(JSON.stringify(event)));
    const before = await stored(purchase.id);
    wait(5 * MINUTE);
    expect(await deliver(signed(JSON.stringify(event)))).toEqual(received);
    expect(await notify(charge)).toEqual(received);
    expect(await periods()).toHaveLength(1);
    expect(await stored(purchase.id)).toEqual(before);
    expect(await events()).toHaveLength(2);
    expect((await events()).every(({ processedAt }) => processedAt !== null)).toBe(true);
  });

  it.each([
    ["a mesma entrega", false],
    ["entregas diferentes", true],
  ])("20 vezes ao mesmo tempo (%s) libera um período", async (_case, distinct) => {
    const { purchase, charge } = await buy();
    const event = delivery(charge);
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        deliver(signed(JSON.stringify(distinct ? { ...event, id: `log_${i}` } : event))),
      ),
    );
    expect(results).toEqual(Array(20).fill(received));
    expect(await periods()).toHaveLength(1);
    expect(await paidUntil()).toBe("2027-02-05 10:00");
    expect((await stored(purchase.id)).status).toBe("paga");
    expect((await events()).every(({ processedAt }) => processedAt !== null)).toBe(true);
  });

  it("webhook, consulta da tela e cron ao mesmo tempo liberam um período", async () => {
    const { purchase, charge } = await buy();
    charge.status = "PAID";
    wait(MINUTE);
    await Promise.all([
      notify(charge),
      get(purchase.id),
      recoverPendingPayments(env),
      notify(charge),
      get(purchase.id),
    ]);
    expect(await periods()).toHaveLength(1);
    expect((await stored(purchase.id)).status).toBe("paga");
  });

  it("queda entre registrar o evento e liberar: responde erro e a repetição libera", async () => {
    const { purchase, charge } = await buy();
    const init = signed(JSON.stringify(delivery(charge)));
    await without("entitlements", async () => {
      expect((await deliver(init)).status).toBe(500);
    });
    expect(await events()).toMatchObject([{ processedAt: null }]);
    expect((await stored(purchase.id)).status).toBe("pendente");

    wait(5_000);
    expect(await deliver(init)).toEqual(received);
    expect(await periods()).toHaveLength(1);
    expect(await events()).toMatchObject([{ receivedAt: NOW, processedAt: NOW + 5_000 }]);
  });

  it("queda no meio da liberação não deixa nada pela metade", async () => {
    const { purchase, charge } = await buy();
    const init = signed(JSON.stringify(delivery(charge)));
    // O período entra, mas a marcação do evento, na mesma transação, falha.
    await server.env.DB.prepare(
      `CREATE TRIGGER quebra BEFORE UPDATE OF processed_at ON webhook_events
        BEGIN SELECT RAISE(ABORT, 'disco cheio'); END`,
    ).run();
    expect((await deliver(init)).status).toBe(500);
    await server.env.DB.prepare("DROP TRIGGER quebra").run();
    expect(await periods()).toEqual([]);
    expect((await stored(purchase.id)).status).toBe("pendente");
    expect(await deliver(init)).toEqual(received);
    expect(await periods()).toHaveLength(1);
  });

  it("pagamento de cobrança que não foi gravada aqui libera pelo ID da compra", async () => {
    abacate.interfere(() => breakTable("purchases"));
    await post(order());
    await restoreTable("purchases");
    abacate.interfere();
    const [charge] = abacate.charges;
    expect(await notify(charge!)).toEqual(received);
    expect(await stored(charge!.externalId)).toMatchObject({
      status: "paga",
      chargeId: charge!.id,
    });
    expect(await periods()).toHaveLength(1);
  });

  it("pagamento que chega depois de a compra vencer libera mesmo assim", async () => {
    const { purchase, charge } = await buy();
    charge.status = "EXPIRED";
    wait(2 * HOUR);
    expect((await get(purchase.id)).body).toMatchObject({ status: "expirada", pixCode: null });
    expect(await notify(charge)).toEqual(received);
    expect((await get(purchase.id)).body).toMatchObject({
      status: "paga",
      paidUntil: Date.UTC(2027, 1, 5, 15),
    });
  });
});

describe("prazo da quadra", () => {
  const pay = async (plan = "mensal") => {
    const { purchase, charge } = await buy({ plan });
    expect(await notify(charge)).toEqual(received);
    return { purchase, charge };
  };

  it("renovar antes do fim soma ao prazo", async () => {
    await pay();
    vi.setSystemTime(Date.UTC(2027, 0, 28, 12));
    await pay("trimestral");
    expect(await paidUntil()).toBe("2027-05-05 10:00");
    const [first, second] = await periods();
    expect(second!.startsAt).toBe(first!.endsAt);
  });

  it("renovar depois de vencer começa no pagamento", async () => {
    await pay();
    vi.setSystemTime(Date.UTC(2027, 1, 20, 18, 30));
    await pay();
    expect((await periods())[1]!.startsAt).toBe(Date.now());
    expect(await paidUntil()).toBe("2027-03-20 15:30");
  });

  it("31/01 + 1 mês termina em 28/02", async () => {
    // 22h em Brasília: em UTC já é 1º de fevereiro.
    vi.setSystemTime(Date.UTC(2027, 1, 1, 1));
    await pay();
    expect(await paidUntil()).toBe("2027-02-28 22:00");
  });

  it("compras pagas ao mesmo tempo somam todos os períodos", async () => {
    for (let round = 0; round < 5; round++) {
      await db.delete(entitlements);
      const orders = [await buy(), await buy({ plan: "trimestral" }), await buy()];
      const results = await Promise.all(orders.map(({ charge }) => notify(charge)));
      expect(results).toEqual(Array(3).fill(received));
      expect(await paidUntil()).toBe("2027-06-05 10:00");
      const all = await periods();
      expect(all).toHaveLength(3);
      expect(all[1]!.startsAt).toBe(all[0]!.endsAt);
      expect(all[2]!.startsAt).toBe(all[1]!.endsAt);
    }
  });
});

describe("métricas", () => {
  it("conta Pix gerado e mensalidade paga uma vez, mesmo com tudo repetido", async () => {
    const body = order();
    const [first] = await Promise.all([post(body), post(body), post(body)]);
    const charge = abacate.chargeOf(first!.body.id);
    await Promise.all([notify(charge), notify(charge), notify(charge)]);
    await notify(charge);
    const names = (
      await db.select().from(usageEvents).where(eq(usageEvents.arenaId, mine.arenaId))
    ).map(({ name }) => name);
    expect(names.sort()).toEqual(["mensalidade_paga", "pix_gerado"]);
  });
});

describe("dinheiro devolvido", () => {
  const refund = { event: "transparent.refunded", status: "REFUNDED" };

  it.each([
    ["reembolso", refund],
    ["disputa perdida", { event: "transparent.disputed", status: "REFUNDED" }],
    ["disputa perdida, no evento próprio", { event: "transparent.lost", status: "LOST" }],
  ])("%s retira o período na hora, e repetir não muda nada", async (_case, event) => {
    const { purchase, charge } = await buy();
    await notify(charge);
    wait(DAY);
    for (let i = 0; i < 2; i++) {
      expect(await notify(charge, event)).toEqual(received);
      expect(await periods()).toEqual([]);
      expect((await get(purchase.id)).body).toMatchObject({
        status: "reembolsada",
        paidUntil: null,
      });
    }
    expect((await events()).every(({ processedAt }) => processedAt !== null)).toBe(true);
  });

  it("reembolso que chega antes do pagamento vale mais: nada é liberado", async () => {
    const { purchase, charge } = await buy();
    expect(await notify(charge, refund)).toEqual(received);
    expect(await notify(charge)).toEqual(received);
    expect(await periods()).toEqual([]);
    expect((await stored(purchase.id)).status).toBe("reembolsada");
  });

  it("queda antes de retirar o período não marca o reembolso como processado", async () => {
    const { purchase, charge } = await buy();
    await notify(charge);
    await db.delete(webhookEvents);
    await db.insert(webhookEvents).values({
      id: "reembolso",
      event: "transparent.refunded",
      chargeId: charge.id,
      receivedAt: NOW,
    });
    // O prazo muda entre ler e gravar, e o banco cai antes da segunda tentativa.
    const batch = db.batch.bind(db);
    vi.spyOn(db, "batch")
      .mockImplementationOnce(async (queries) => {
        await db.update(entitlements).set({ endsAt: NOW + 60 * DAY });
        return batch(queries);
      })
      .mockRejectedValueOnce(new Error("queda"));
    const settlement = { chargeId: charge.id, eventId: "reembolso", now: NOW };
    await expect(revokePeriod(db, await stored(purchase.id), settlement)).rejects.toThrow("queda");
    expect(await periods()).toHaveLength(1);
    expect(await events()).toMatchObject([{ processedAt: null }]);

    await revokePeriod(db, await stored(purchase.id), settlement);
    expect(await periods()).toHaveLength(0);
    expect(await events()).toMatchObject([{ processedAt: NOW }]);
  });

  it("disputa aberta mantém o acesso; ganha não soma outro período", async () => {
    const { charge } = await buy();
    await notify(charge);
    for (const status of ["UNDER_DISPUTE", "PAID"]) {
      expect(await notify(charge, { event: "transparent.disputed", status })).toEqual(received);
      expect(await periods()).toHaveLength(1);
      expect(await paidUntil()).toBe("2027-02-05 10:00");
    }
  });

  it("reembolsar a primeira de várias compras adianta as outras, sem tempo de graça", async () => {
    const orders = [await buy(), await buy(), await buy({ plan: "trimestral" })];
    for (const { charge } of orders) await notify(charge);
    expect(await paidUntil()).toBe("2027-06-05 10:00");

    // Dez dias depois, restam 21 dos 31 dias do primeiro período.
    wait(10 * DAY);
    expect(await notify(orders[0]!.charge, refund)).toEqual(received);
    const left = await periods();
    expect(left.map(({ purchaseId }) => purchaseId)).toEqual([
      orders[1]!.purchase.id,
      orders[2]!.purchase.id,
    ]);
    expect(left[0]!.startsAt).toBe(Date.now());
    expect(left[1]!.startsAt).toBe(left[0]!.endsAt);
    expect(await paidUntil()).toBe("2027-05-15 10:00");
  });

  it("reembolso na hora, com períodos seguidos do mesmo tamanho", async () => {
    // Todos andam 31 dias: cada um passa a começar onde o anterior começava.
    vi.setSystemTime(Date.UTC(2026, 11, 5, 13));
    const orders = [await buy(), await buy(), await buy()];
    for (const { charge } of orders) await notify(charge);
    const before = await periods();
    expect(await notify(orders[0]!.charge, refund)).toEqual(received);
    const after = await periods();
    expect(after.map(({ startsAt }) => startsAt)).toEqual(
      before.slice(0, 2).map(({ startsAt }) => startsAt),
    );
    expect(await paidUntil()).toBe("2027-02-02 10:00");
  });

  it("reembolsar período já usado não mexe no atual nem no de outra quadra", async () => {
    const old = await buy();
    await notify(old.charge);
    const other = await seedArena(db);
    await notify((await buy({ arenaId: other.arenaId }, other.owner)).charge);
    wait(40 * DAY);
    const current = await buy();
    await notify(current.charge);
    const [, before] = await periods();

    await notify(old.charge, refund);
    expect(await periods()).toEqual([before]);
    expect(await paidUntil(other.arenaId)).toBe("2027-02-05 10:00");
  });

  it("reembolso e pagamento de outra compra ao mesmo tempo não perdem nem criam prazo", async () => {
    for (let round = 0; round < 5; round++) {
      await db.delete(entitlements);
      const [first, second] = [await buy(), await buy()];
      await notify(first.charge);
      await Promise.all([notify(first.charge, refund), notify(second.charge)]);
      const left = await periods();
      expect(left.map(({ purchaseId }) => purchaseId)).toEqual([second.purchase.id]);
      expect(left[0]!.startsAt).toBe(NOW);
    }
  });
});

describe("GET /api/billing/purchases/:id", () => {
  it("recupera o pagamento cujo webhook não chegou", async () => {
    const { purchase, charge } = await buy();
    charge.status = "PAID";
    wait(20_000);
    expect((await get(purchase.id)).body).toMatchObject({
      status: "paga",
      paidAt: NOW + 20_000,
      paidUntil: Date.UTC(2027, 1, 5, 13, 0, 20),
    });
    // O webhook atrasado não soma outro.
    expect(await notify(charge)).toEqual(received);
    expect(await periods()).toHaveLength(1);
  });

  it("consulta a AbacatePay no máximo uma vez a cada 15 segundos", async () => {
    const { purchase } = await buy();
    for (let second = 0; second < 60; second += 3) {
      await Promise.all([get(purchase.id), get(purchase.id)]);
      wait(3_000);
    }
    expect(abacate.count("check")).toBe(3);
  });

  it("vencida vira expirada, inclusive com a AbacatePay fora do ar", async () => {
    const { purchase, charge } = await buy();
    abacate.interfere(() => abacate.refuse(500, "Internal error"));
    wait(HOUR - 1);
    expect((await get(purchase.id)).body).toEqual(purchase);
    wait(20_000);
    expect((await get(purchase.id)).body).toMatchObject({ status: "expirada", pixCode: null });

    // Foi paga no último segundo: quando a AbacatePay volta, o acesso é liberado.
    abacate.interfere();
    charge.status = "PAID";
    wait(20_000);
    expect((await get(purchase.id)).body.status).toBe("paga");
  });

  it.each([
    ["EXPIRED", "expirada"],
    ["CANCELLED", "cancelada"],
    ["FAILED", "cancelada"],
    ["REFUNDED", "reembolsada"],
    ["UNDER_DISPUTE", "pendente"],
    ["PENDING", "pendente"],
  ])("cobrança %s deixa a compra %s, sem liberar", async (status, expected) => {
    const { purchase, charge } = await buy();
    charge.status = status;
    wait(20_000);
    expect((await get(purchase.id)).body.status).toBe(expected);
    expect(await periods()).toEqual([]);
  });

  it("sem as variáveis, mostra o que está gravado", async () => {
    const { purchase } = await buy();
    wait(20_000);
    const result = await get(purchase.id, mine.owner, { DB: env.DB } as Bindings);
    expect(result).toEqual({ status: 200, body: purchase });
    expect(abacate.count("check")).toBe(0);
  });

  it("compra paga não gera consulta", async () => {
    const { purchase, charge } = await buy();
    await notify(charge);
    wait(HOUR);
    await get(purchase.id);
    expect(abacate.count("check")).toBe(0);
  });
});

describe("cron", () => {
  it("libera pagamento sem webhook e com a tela fechada, até de compra vencida", async () => {
    const [first, second] = [await buy(), await buy()];
    wait(2 * HOUR);
    await get(second.purchase.id);
    expect((await stored(second.purchase.id)).status).toBe("expirada");
    first.charge.status = second.charge.status = "PAID";
    wait(5 * MINUTE);
    await recoverPendingPayments(env);
    expect((await stored(first.purchase.id)).status).toBe("paga");
    expect((await stored(second.purchase.id)).status).toBe("paga");
    expect(await paidUntil()).toBe("2027-03-05 12:05");
    await recoverPendingPayments(env);
    expect(await periods()).toHaveLength(2);
  });

  it("consulta até 10 por vez, em rodízio, e só as dos últimos 3 dias", async () => {
    await buy();
    wait(4 * DAY);
    const recent = [];
    for (let i = 0; i < 3; i++) {
      const { arenaId, owner } = await seedArena(db);
      for (let j = 0; j < 5; j++) recent.push(await buy({ arenaId }, owner));
    }
    wait(MINUTE);
    await recoverPendingPayments(env);
    expect(abacate.count("check")).toBe(10);
    wait(5 * MINUTE);
    await recoverPendingPayments(env);
    expect(abacate.count("check")).toBe(20);

    // As 15 recentes foram vistas; a antiga, não.
    const checked = (await db.select().from(purchases)).filter(
      ({ createdAt, updatedAt }) => updatedAt > createdAt,
    );
    expect(checked.map(({ id }) => id).sort()).toEqual(recent.map((r) => r.purchase.id).sort());
  });

  it("a falha de uma compra não impede as outras", async () => {
    const orders = [await buy(), await buy(), await buy()];
    for (const { charge } of orders) charge.status = "PAID";
    let calls = 0;
    abacate.interfere(() => {
      if (++calls === 1) throw new TypeError("Network connection lost.");
    });
    wait(MINUTE);
    await recoverPendingPayments(env);
    expect(await periods()).toHaveLength(2);
    wait(MINUTE);
    await recoverPendingPayments(env);
    expect(await periods()).toHaveLength(3);
  });

  it("percebe o reembolso cujo webhook não chegou, conferindo uma vez por dia", async () => {
    const [refunded, kept] = [await buy({ plan: "trimestral" }), await buy()];
    for (const { charge } of [refunded, kept]) {
      charge.status = "PAID";
      await notify(charge);
    }
    refunded.charge.status = "REFUNDED";
    wait(DAY - 1);
    await recoverPendingPayments(env);
    expect(abacate.count("check")).toBe(0);

    wait(1);
    await recoverPendingPayments(env);
    await recoverPendingPayments(env);
    expect(abacate.count("check")).toBe(2);
    expect((await stored(refunded.purchase.id)).status).toBe("reembolsada");
    expect((await stored(kept.purchase.id)).status).toBe("paga");
    expect(await periods()).toHaveLength(1);

    // Depois de 30 dias, para de perguntar.
    wait(30 * DAY);
    await recoverPendingPayments(env);
    expect(abacate.count("check")).toBe(2);
  });

  it("não tira o período se a AbacatePay não responder", async () => {
    const { purchase, charge } = await buy();
    await notify(charge);
    abacate.interfere(() => {
      throw new TypeError("Network connection lost.");
    });
    wait(DAY);
    await recoverPendingPayments(env);
    expect((await stored(purchase.id)).status).toBe("paga");
    expect(await periods()).toHaveLength(1);
  });

  it("sem as variáveis, não faz nada", async () => {
    await buy();
    wait(MINUTE);
    await recoverPendingPayments({ DB: env.DB } as Bindings);
    expect(abacate.count("check")).toBe(0);
    expect(logs).toEqual([]);
  });
});

describe("alerta de pagamento parado", () => {
  const health = async (method = "GET") => {
    const response = await as(null).request("/api/health/payments", { method }, env);
    return { status: response.status, text: await response.text() };
  };
  const ok = { status: 200, text: '{"status":"ok"}' };
  const problem = { status: 503, text: '{"status":"problema"}' };

  it("sem nada parado, está tudo bem: pendente, vencida, paga e reembolsada", async () => {
    expect(await health()).toEqual(ok);
    await buy();
    const [paid, refunded] = [await buy(), await buy()];
    await notify(paid.charge);
    await notify(refunded.charge);
    await notify(refunded.charge, { event: "transparent.refunded", status: "REFUNDED" });
    wait(DAY);
    expect(await health()).toEqual(ok);
  });

  it("entrega que falhou avisa depois de 10 minutos e para quando a repetição resolve", async () => {
    const { charge } = await buy();
    const init = signed(JSON.stringify(delivery(charge)));
    await without("entitlements", async () => {
      expect((await deliver(init)).status).toBe(500);
    });
    wait(10 * MINUTE - 1);
    expect(await health()).toEqual(ok);
    wait(1);
    expect(await health()).toEqual(problem);
    // O monitor pode consultar só o cabeçalho.
    expect(await health("HEAD")).toEqual({ status: 503, text: "" });

    expect(await deliver(init)).toEqual(received);
    expect(await health()).toEqual(ok);
  });

  it("entrega recusada por valor diferente continua avisando", async () => {
    const { charge } = await buy();
    expect((await notify({ ...charge, amount: 1 })).status).toBe(400);
    wait(DAY);
    expect(await health()).toEqual(problem);
  });

  it("compra paga sem período avisa na hora", async () => {
    const { purchase, charge } = await buy();
    await notify(charge);
    expect(await health()).toEqual(ok);
    await db.delete(entitlements).where(eq(entitlements.purchaseId, purchase.id));
    expect(await health()).toEqual(problem);
  });

  it("banco fora do ar também não responde 200", async () => {
    await without("webhook_events", async () => {
      expect((await health()).status).toBe(500);
    });
  });
});

describe("no Worker de verdade", () => {
  const send = async (init: RequestInit) =>
    (await server.fetch("/api/billing/webhook", init as {})).status;

  it("confere a assinatura e libera o período", async () => {
    const { purchase, charge } = await buy();
    const init = signed(JSON.stringify(delivery(charge)));
    expect(await send({ ...init, body: `${init.body} ` })).toBe(401);
    expect(await periods()).toEqual([]);
    expect(await send(init)).toBe(200);
    expect(await send(init)).toBe(200);
    expect(await periods()).toHaveLength(1);
    expect((await stored(purchase.id)).status).toBe("paga");
  });

  it("o cron está ligado ao código", async () => {
    // Sem compra em aberto, para não sair nenhuma chamada para fora.
    expect(await server.scheduled({ cron: "*/5 * * * *" })).toMatchObject({ outcome: "ok" });
  });
});
