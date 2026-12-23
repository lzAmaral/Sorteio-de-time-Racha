import { ERROR_STATUS, MAX_ATTENDANCES } from "@racha/contracts";
import type {
  AttendanceInput,
  AttendanceReceipt,
  BookingByLink,
  ErrorCode,
  Racha,
} from "@racha/contracts";
import { createDb, newId } from "@racha/db";
import type { Db } from "@racha/db";
import { arenas, attendances, bookings, rachas } from "@racha/db/schema";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src";
import { occupySlots, releaseSlots } from "../src/modules/bookings/slots";
import { seedArena } from "./support/seed";
import { startWorker } from "./support/worker";
import type { TestWorker } from "./support/worker";

const HOUR = 60 * 60_000;
/** Segunda-feira, 9h de Brasília; o jogo é às 19h. */
const NOW = Date.UTC(2027, 0, 4, 12);
const SEVEN_PM = NOW + 10 * HOUR;

let server: TestWorker;
let db: Db;

beforeAll(async () => {
  server = await startWorker();
  db = createDb(server.env.DB);
}, 60_000);

afterAll(() => server.close());

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOW }));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// --- Cenário ---

const SECRET = { name: "Fulano Secreto", phone: "+5511912345678", note: "Anotação do dono" };

/** Uma reserva das 19h às 20h em uma arena nova. */
async function book(status: "solicitada" | "confirmada" = "confirmada", startsAt = SEVEN_PM) {
  const { arenaId, courtId, owner } = await seedArena(db);
  await db
    .update(arenas)
    .set({ pixKey: "arena@example.com", pixKeyType: "email", pixReceiverName: "Recebedor" })
    .where(eq(arenas.id, arenaId));
  const result = await occupySlots(
    db,
    {
      arenaId,
      courtId,
      startsAt,
      durationMinutes: 60,
      status,
      origin: "online",
      customerName: SECRET.name,
      customerPhone: SECRET.phone,
      note: SECRET.note,
      priceCents: 12_000,
      expiresAt: status === "solicitada" ? NOW + HOUR : null,
      requestId: crypto.randomUUID(),
    },
    NOW,
  );
  if (!result.ok) throw new Error(result.code);
  return { ...result.booking, owner, slug: `arena-${arenaId}` };
}

async function call<T = never>(method: string, path: string, body?: object) {
  const response = await app.request(
    path,
    {
      method,
      ...(body && {
        body: JSON.stringify(body),
        headers: { "Content-Type": "application/json" },
      }),
    },
    server.env,
  );
  return { status: response.status, body: (await response.json()) as T };
}

const create = (bookingToken: string, maxPlayers = 14) =>
  call<Racha>("POST", `/api/public/bookings/${bookingToken}/racha`, { maxPlayers });
const open = (token: string) => call<Racha>("GET", `/api/public/rachas/${token}`);
const openBooking = (token: string) =>
  call<BookingByLink>("GET", `/api/public/bookings/${token}`);
const answer = (token: string, input: object) =>
  call<AttendanceReceipt>("PUT", `/api/public/rachas/${token}/attendance`, input);
/** O que só quem reservou muda, com o token da reserva. */
const change = (bookingToken: string, patch: object) =>
  call<Racha>("PATCH", `/api/public/bookings/${bookingToken}/racha`, patch);

/** Reserva confirmada com a lista criada. */
async function list(maxPlayers = 14) {
  const booking = await book();
  const { status, body } = await create(booking.token, maxPlayers);
  expect(status, JSON.stringify(body)).toBe(201);
  return { booking, token: body.token };
}

/** Um jogador com o próprio aparelho. Cada resposta precisa ser aceita. */
function player(token: string, name: string) {
  const deviceId = crypto.randomUUID();
  const send = async (data: Partial<AttendanceInput> = {}) => {
    const { status, body } = await answer(token, { deviceId, name, going: true, ...data });
    expect(status, JSON.stringify(body)).toBe(200);
    return body;
  };
  return {
    deviceId,
    /** Confirma e devolve o ID da resposta. */
    enter: async () => (await send()).attendanceId,
    confirm: async (data: Partial<AttendanceInput> = {}) => (await send(data)).racha,
    decline: async () => (await send({ going: false })).racha,
  };
}

/** Todos os IDs que a lista mostra, na ordem da fila. */
const idsOf = ({ confirmed, waitlist }: Racha) => [...confirmed, ...waitlist].map(({ id }) => id);
const rowsOf = async (token: string) =>
  db
    .select({ id: attendances.id, name: attendances.name, going: attendances.going })
    .from(attendances)
    .innerJoin(rachas, eq(rachas.id, attendances.rachaId))
    .where(eq(rachas.token, token));

/** Enche a lista direto no banco, com `count` respostas falsas. */
async function flood(token: string, count: number, going = true) {
  const { id } = (await db.select().from(rachas).where(eq(rachas.token, token)).get())!;
  await db.run(sql`insert into attendances
    (id, racha_id, device_id, name, goalkeeper, going, confirmed_at, created_at, updated_at)
    select substr(${newId()}, 1, 22) || printf('%03d', value), ${id}, 'aparelho-' || value, 'J', 0,
      ${going ? 1 : 0}, ${going ? sql`${NOW} + value` : sql`null`}, 0, value
    from json_each(${JSON.stringify(Array.from({ length: count }, (_, i) => i))})`);
}

const names = (players: Racha["confirmed"]) => players.map(({ name }) => name).join(" ");
/** "quem joga | quem espera" */
const lineup = ({ confirmed, waitlist }: Racha) => `${names(confirmed)} | ${names(waitlist)}`;
const lineupOf = async (token: string) => lineup((await open(token)).body);

const listsOf = (bookingId: string) =>
  db.select().from(rachas).where(eq(rachas.bookingId, bookingId));

const errorOf = (code: ErrorCode, message: unknown = expect.any(String)) => ({
  status: ERROR_STATUS[code],
  body: { error: { code, message } },
});
const NOT_FOUND = errorOf("not_found", "Não encontrado.");
const DEAD_BOOKING = errorOf("invalid_transition", "A reserva desse jogo não vale mais.");
const FINISHED = errorOf("invalid_transition", "Esse jogo já acabou.");

// --- Criar ---

describe("criar a lista", () => {
  it("devolve a lista vazia, com o jogo e o caminho da quadra, e a reserva passa a ter o link", async () => {
    const booking = await book();
    expect((await openBooking(booking.token)).body.rachaToken).toBeNull();

    const created = await create(booking.token, 12);
    expect(created).toEqual({
      status: 201,
      body: {
        token: expect.stringMatching(/^[0-9a-z]{25}$/),
        arena: { slug: booking.slug, name: "Arena Teste" },
        courtName: "Quadra 1",
        startsAt: SEVEN_PM,
        endsAt: SEVEN_PM + HOUR,
        cancelled: false,
        maxPlayers: 12,
        confirmed: [],
        waitlist: [],
        declinedCount: 0,
      },
    });
    const { token } = created.body;
    expect(token).not.toBe(booking.token);
    expect(await open(token)).toEqual({ status: 200, body: created.body });
    expect((await openBooking(booking.token)).body.rachaToken).toBe(token);
  });

  it("20 toques ao mesmo tempo criam uma só, e todos recebem a mesma", async () => {
    const booking = await book();
    const responses = await Promise.all(
      Array.from({ length: 20 }, (_, i) => create(booking.token, 10 + i)),
    );
    expect(await listsOf(booking.id)).toHaveLength(1);
    expect(responses).toEqual(Array(20).fill({ status: 201, body: responses[0]!.body }));
  });

  it("de novo, devolve a que existe com quem já confirmou, sem trocar o limite", async () => {
    const { booking, token } = await list(2);
    await player(token, "Ana").confirm();
    const { body } = await create(booking.token, 30);
    expect(body).toMatchObject({ token, maxPlayers: 2, confirmed: [{ name: "Ana" }] });

    // Vale também depois que a reserva caiu ou o jogo acabou.
    await releaseSlots(db, [booking.id], "cancelada", NOW);
    vi.setSystemTime(SEVEN_PM + HOUR);
    expect(await create(booking.token)).toEqual({
      status: 201,
      body: { ...body, cancelled: true },
    });
  });

  it("espera a quadra confirmar o pedido", async () => {
    const booking = await book("solicitada");
    expect(await create(booking.token)).toEqual(
      errorOf(
        "invalid_transition",
        "A quadra ainda não confirmou essa reserva. Crie a lista depois da confirmação.",
      ),
    );
    expect(await listsOf(booking.id)).toEqual([]);
    await db.update(bookings).set({ status: "confirmada" }).where(eq(bookings.id, booking.id));
    expect((await create(booking.token)).status).toBe(201);
  });

  it("recusa reserva que caiu ou já acabou, sem gravar nada", async () => {
    for (const status of ["recusada", "cancelada", "expirada"] as const) {
      const booking = await book();
      await db.update(bookings).set({ status }).where(eq(bookings.id, booking.id));
      expect(await create(booking.token), status).toEqual(DEAD_BOOKING);
      expect(await listsOf(booking.id)).toEqual([]);
    }
    const overdue = await book("solicitada");
    vi.setSystemTime(NOW + HOUR);
    expect(await create(overdue.token)).toEqual(DEAD_BOOKING);

    const booking = await book();
    vi.setSystemTime(SEVEN_PM + HOUR);
    expect(await create(booking.token)).toEqual(FINISHED);
    expect(await listsOf(booking.id)).toEqual([]);
    // Com o jogo em andamento ainda dá tempo de montar os times.
    vi.setSystemTime(SEVEN_PM + HOUR - 1);
    expect((await create(booking.token)).status).toBe(201);
  });

  it("aceita de 2 a 60 jogadores", async () => {
    const { token } = await book();
    for (const maxPlayers of [1, 61, 10.5]) {
      expect(await create(token, maxPlayers), String(maxPlayers)).toEqual(
        errorOf("invalid_input"),
      );
    }
    expect((await create(token, 60)).body.maxPlayers).toBe(60);
  });
});

// --- Vagas e fila ---

describe("vagas e reserva", () => {
  it("na última vaga, entre 20 ao mesmo tempo, um entra e 19 vão para a reserva", async () => {
    vi.useRealTimers();
    const booking = await book("confirmada", Math.ceil(Date.now() / HOUR) * HOUR + 24 * HOUR);
    const send = async (method: string, path: string, body?: object) => {
      const response = await server.fetch(path, {
        method,
        ...(body && {
          body: JSON.stringify(body),
          headers: { "Content-Type": "application/json" },
        }),
      });
      expect(response.status).toBeLessThan(300);
      return (await response.json()) as never;
    };
    const { token }: Racha = await send("POST", `/api/public/bookings/${booking.token}/racha`, {
      maxPlayers: 10,
    });
    const confirm = async (name: string) => {
      const { racha: list }: AttendanceReceipt = await send(
        "PUT",
        `/api/public/rachas/${token}/attendance`,
        { deviceId: crypto.randomUUID(), name, going: true },
      );
      return { name, list };
    };
    for (let i = 1; i <= 9; i++) await confirm(`Titular ${i}`);

    const answers = await Promise.all(Array.from({ length: 20 }, (_, i) => confirm(`P${i}`)));
    const final: Racha = await send("GET", `/api/public/rachas/${token}`);
    expect(final.confirmed).toHaveLength(10);
    expect(final.waitlist).toHaveLength(19);
    // Quem leu que estava dentro continua dentro, e quem leu que era o 3º da reserva é o 3º.
    const order = [...final.confirmed, ...final.waitlist].map(({ name }) => name);
    for (const { name, list } of answers) {
      const seen = [...list.confirmed, ...list.waitlist].map((entry) => entry.name);
      expect(seen.at(-1)).toBe(name);
      expect(seen).toEqual(order.slice(0, seen.length));
    }
    // O Worker de verdade também mostra o link na reserva.
    const { rachaToken }: BookingByLink = await send(
      "GET",
      `/api/public/bookings/${booking.token}`,
    );
    expect(rachaToken).toBe(token);
  });

  it("a fila segue a ordem de confirmação, mesmo no mesmo milissegundo", async () => {
    const { token } = await list(2);
    const letters = [..."ABCDEFGH"];
    for (const name of letters) await player(token, name).confirm();
    expect(await lineupOf(token)).toBe("A B | C D E F G H");
  });

  it("pedido que chegou antes e gravou depois não tira a vaga de quem já entrou", async () => {
    const { token } = await list(2);
    vi.setSystemTime(NOW + 5_000);
    await player(token, "A").confirm();
    expect(lineup(await player(token, "B").confirm())).toBe("A B | ");
    vi.setSystemTime(NOW);
    expect(lineup(await player(token, "C").confirm())).toBe("A B | C");
  });

  it("quem desiste abre vaga para o primeiro da reserva, e se voltar vai para o fim", async () => {
    const { token } = await list(2);
    const [a, b, c, d, e] = ["A", "B", "C", "D", "E"].map((name) => player(token, name));
    for (const each of [a, b, c, d]) await each!.confirm();

    const without = await a!.decline();
    expect(lineup(without)).toBe("B C | D");
    expect(without.declinedCount).toBe(1);
    // Quem confirmou enquanto A estava fora passa na frente.
    await e!.confirm();
    const back = await a!.confirm();
    expect(lineup(back)).toBe("B C | D E A");
    expect(back.declinedCount).toBe(0);
    // Desistir da reserva não mexe em quem está dentro.
    expect(lineup(await d!.decline())).toBe("B C | E A");
  });

  it("duas desistências ao mesmo tempo promovem dois", async () => {
    const { token } = await list(2);
    const [a, b, c, d, e] = ["A", "B", "C", "D", "E"].map((name) => player(token, name));
    for (const each of [a, b, c, d, e]) await each!.confirm();
    await Promise.all([a!.decline(), b!.decline()]);
    expect(await lineupOf(token)).toBe("C D | E");
  });

  it("quem já disse que não vai conta à parte e não ocupa vaga", async () => {
    const { token } = await list(2);
    const body = await player(token, "Ausente").decline();
    expect(body).toMatchObject({ confirmed: [], waitlist: [], declinedCount: 1 });
    expect(JSON.stringify(body)).not.toContain("Ausente");
  });
});

// --- A própria resposta ---

describe("a resposta é do aparelho", () => {
  it("repetir o envio não duplica nem muda o lugar, em sequência ou junto", async () => {
    const { token } = await list(2);
    const [a, b, c] = ["A", "B", "C"].map((name) => player(token, name));
    await Promise.all(Array.from({ length: 10 }, () => a!.confirm()));
    await b!.confirm();
    await c!.confirm();
    vi.setSystemTime(NOW + HOUR);
    expect(lineup(await a!.confirm())).toBe("A B | C");
    await b!.decline();
    expect((await b!.decline()).declinedCount).toBe(1);
    expect(await lineupOf(token)).toBe("A C | ");
  });

  it("corrigir o nome ou virar goleiro mantém o lugar", async () => {
    const { token } = await list(2);
    const [a, b, c] = ["A", "B", "C"].map((name) => player(token, name));
    for (const each of [a, b, c]) await each!.confirm();
    const { confirmed, waitlist } = await a!.confirm({ name: "  Ana  ", goalkeeper: true });
    expect(confirmed).toMatchObject([
      { name: "Ana", goalkeeper: true },
      { name: "B", goalkeeper: false },
    ]);
    expect(waitlist).toMatchObject([{ name: "C", goalkeeper: false }]);
    expect((await a!.confirm()).confirmed[0]).toMatchObject({ name: "A", goalkeeper: false });
  });

  it("dois Joões são duas pessoas, e um não altera a resposta do outro", async () => {
    const { token } = await list(2);
    const [first, second] = [player(token, "João"), player(token, "João")];
    await first.confirm({ goalkeeper: true });
    await player(token, "Bia").confirm();
    expect(lineup(await second.confirm())).toBe("João Bia | João");

    // O segundo desiste: quem sai é o da reserva, e não o goleiro.
    const { confirmed, waitlist } = await second.decline();
    expect(confirmed[0]).toMatchObject({ name: "João", goalkeeper: true });
    expect(waitlist).toEqual([]);
  });

  it("outro aparelho com o mesmo nome entra como outra pessoa, sem tirar ninguém", async () => {
    const { token } = await list();
    await player(token, "Alvo").confirm();
    const body = await player(token, "Alvo").decline();
    expect(lineup(body)).toBe("Alvo | ");
    expect(body.declinedCount).toBe(1);
  });

  it("diz qual é a resposta de quem enviou, e o ID segue com ela na fila", async () => {
    const { token } = await list(2);
    const [first, ana, second] = [
      player(token, "João"),
      player(token, "Ana"),
      player(token, "João"),
    ];
    const [firstId, anaId, secondId] = [
      await first.enter(),
      await ana.enter(),
      await second.enter(),
    ];
    expect(idsOf((await open(token)).body)).toEqual([firstId, anaId, secondId]);
    // O primeiro João sai e volta para trás do segundo. Pelo nome, os dois se confundiriam.
    await first.decline();
    expect(await first.enter()).toBe(firstId);
    expect(idsOf((await open(token)).body)).toEqual([anaId, secondId, firstId]);
    // Corrigir o nome, desistir e repetir também não mudam o ID.
    expect(idsOf(await second.confirm({ name: "João P." }))[1]).toBe(secondId);
    expect(idsOf(await second.decline())).not.toContain(secondId);
    expect(await second.enter()).toBe(secondId);
  });

  it("nome com caractere invisível é gravado limpo, e o ID diz de quem é", async () => {
    const { token } = await list();
    await player(token, "João").confirm();
    const { attendanceId, racha } = (
      await answer(token, {
        deviceId: crypto.randomUUID(),
        name: "\u2068Jo\u200bão\u2069",
        going: true,
      })
    ).body;
    expect(racha.confirmed.map(({ name }) => name)).toEqual(["João", "João"]);
    expect(racha.confirmed.findIndex(({ id }) => id === attendanceId)).toBe(1);
  });

  it("o mesmo aparelho responde em cada lista separadamente", async () => {
    const [one, other] = [await list(), await list()];
    const deviceId = crypto.randomUUID();
    await answer(one.token, { deviceId, name: "A", going: true });
    await answer(other.token, { deviceId, name: "A", going: false });
    expect(await lineupOf(one.token)).toBe("A | ");
    expect(await lineupOf(other.token)).toBe(" | ");
  });
});

// --- Quem organiza ---

describe("quem reservou muda a lista", () => {
  it("tira uma resposta ou várias, e repetir não dá erro nem tira mais ninguém", async () => {
    const { booking, token } = await list(3);
    const ids: string[] = [];
    for (const name of [..."ABCDEF"]) ids.push(await player(token, name).enter());

    const removed = await change(booking.token, { removeIds: [ids[1]] });
    expect(removed.status).toBe(200);
    expect(lineup(removed.body)).toBe("A C D | E F");
    // Quem sai não vira "não vai": a resposta some.
    expect(removed.body.declinedCount).toBe(0);
    expect(await open(token)).toEqual(removed);

    const patch = { removeIds: [ids[0], ids[1], ids[4], ids[4]] };
    const many = await change(booking.token, patch);
    expect(lineup(many.body)).toBe("C D F | ");
    expect(await change(booking.token, patch)).toEqual(many);
    expect(await rowsOf(token)).toHaveLength(3);
  });

  it("quem foi tirado pode responder de novo, com outro ID e no fim da fila", async () => {
    const { booking, token } = await list(2);
    const [a, b, c] = ["A", "B", "C"].map((name) => player(token, name));
    const first = await a!.enter();
    await b!.enter();
    await c!.enter();
    await change(booking.token, { removeIds: [first] });
    const again = await a!.enter();
    expect(again).not.toBe(first);
    expect(await lineupOf(token)).toBe("B C | A");
    // O pedido antigo, repetido agora, não tira a resposta nova.
    await change(booking.token, { removeIds: [first] });
    expect(await lineupOf(token)).toBe("B C | A");
  });

  it("diminuir as vagas joga os últimos para a fila; aumentar puxa da fila", async () => {
    const { booking, token } = await list(4);
    for (const name of [..."ABCDE"]) await player(token, name).confirm();
    expect(await lineupOf(token)).toBe("A B C D | E");
    const less = await change(booking.token, { maxPlayers: 2 });
    expect([less.body.maxPlayers, lineup(less.body)]).toEqual([2, "A B | C D E"]);
    expect(await change(booking.token, { maxPlayers: 2 })).toEqual(less);
    const more = await change(booking.token, { maxPlayers: 5 });
    expect([more.body.maxPlayers, lineup(more.body)]).toEqual([5, "A B C D E | "]);
    // Quem responde depois já vê o número novo.
    expect(lineup(await player(token, "F").confirm())).toBe("A B C D E | F");
  });

  it("muda as vagas e tira nomes juntos, ou nada", async () => {
    const { booking, token } = await list(4);
    const a = await player(token, "A").enter();
    for (const name of [..."BCD"]) await player(token, name).confirm();
    const patch = { maxPlayers: 2, removeIds: [a] };

    vi.spyOn(console, "error").mockImplementation(() => {});
    await db.run(sql`create trigger falha before delete on attendances
      begin select raise(abort, 'falha simulada'); end`);
    try {
      expect(await change(booking.token, patch)).toEqual(errorOf("internal_error"));
    } finally {
      await db.run(sql`drop trigger falha`);
    }
    expect((await open(token)).body).toMatchObject({ maxPlayers: 4 });
    expect(await lineupOf(token)).toBe("A B C D | ");

    expect(lineup((await change(booking.token, patch)).body)).toBe("B C | D");
  });

  it("tirar nomes não desfaz um número de vagas trocado ao mesmo tempo", async () => {
    const { booking, token } = await list(4);
    const id = await player(token, "A").enter();
    await Promise.all([
      change(booking.token, { maxPlayers: 9 }),
      ...Array.from({ length: 8 }, () => change(booking.token, { removeIds: [id] })),
    ]);
    expect((await open(token)).body).toMatchObject({ maxPlayers: 9, confirmed: [] });
  });

  it("duas respostas ao mesmo tempo que uma remoção: sai só quem foi tirado", async () => {
    for (let round = 0; round < 5; round++) {
      const { booking, token } = await list(3);
      const [a, b, c, d] = ["A", "B", "C", "D"].map((name) => player(token, name));
      await a!.enter();
      const removed = await b!.enter();
      const answers = await Promise.all([
        c!.enter(),
        change(booking.token, { removeIds: [removed] }),
        d!.enter(),
      ]);
      const final = (await open(token)).body;
      expect(names(final.confirmed)).toMatch(/^A (C D|D C)$/);
      expect(final.waitlist).toEqual([]);
      expect(idsOf(final)).toEqual(expect.arrayContaining([answers[0], answers[2]]));
    }
  });

  it("quem troca a resposta enquanto é tirado sai, ou volta no fim: nunca fica duas vezes", async () => {
    for (let round = 0; round < 5; round++) {
      const { booking, token } = await list(3);
      const [a, b] = [player(token, "A"), player(token, "B")];
      const removed = await a.enter();
      await b.enter();
      await Promise.all([
        a.confirm({ name: "Ana" }),
        change(booking.token, { removeIds: [removed] }),
      ]);
      expect(["B | ", "B Ana | "]).toContain(await lineupOf(token));
    }
  });

  it("ID de outra lista não tira ninguém, e a resposta não diz que ele existe", async () => {
    const [mine, other] = [await list(), await list()];
    await player(mine.token, "Meu").enter();
    const [going, declined] = [player(other.token, "Alvo"), player(other.token, "Ausente")];
    const target = await going.enter();
    await declined.decline();
    const absent = (await rowsOf(other.token)).find((row) => !row.going)!.id;

    const unknown = await change(mine.booking.token, { removeIds: [newId()] });
    for (const id of [target, absent]) {
      expect(await change(mine.booking.token, { removeIds: [id] })).toEqual(unknown);
    }
    expect(await lineupOf(mine.token)).toBe("Meu | ");
    expect(await lineupOf(other.token)).toBe("Alvo | ");
    expect(await rowsOf(other.token)).toHaveLength(2);
  });

  it("com o link da lista, ou qualquer outro, é o mesmo 404 e nada muda", async () => {
    const { booking, token } = await list();
    const id = await player(token, "A").enter();
    const patch = { maxPlayers: 2, removeIds: [id] };
    for (const wrong of [token, booking.id, id, newId(), "1"]) {
      expect(await change(wrong, patch), wrong).toEqual(NOT_FOUND);
    }
    // Reserva que ainda não tem lista.
    expect(await change((await book()).token, patch)).toEqual(NOT_FOUND);
    expect((await open(token)).body).toMatchObject({ maxPlayers: 14, confirmed: [{ id }] });
  });

  it("só enquanto a reserva vale e o jogo não acabou", async () => {
    const { booking, token } = await list();
    const id = await player(token, "A").enter();
    vi.setSystemTime(SEVEN_PM + HOUR);
    expect(await change(booking.token, { removeIds: [id] })).toEqual(FINISHED);
    vi.setSystemTime(NOW);
    await releaseSlots(db, [booking.id], "cancelada", NOW);
    expect(await change(booking.token, { maxPlayers: 2 })).toEqual(DEAD_BOOKING);
    expect((await open(token)).body).toMatchObject({ maxPlayers: 14, confirmed: [{ id }] });
  });

  it(`limpa ${MAX_ATTENDANCES} nomes falsos de uma vez, e a lista volta a receber gente`, async () => {
    const { booking, token } = await list();
    await flood(token, MAX_ATTENDANCES);
    const ana = { deviceId: crypto.randomUUID(), name: "Ana", going: true };
    expect((await answer(token, ana)).status).toBe(ERROR_STATUS.limit_reached);

    const removeIds = idsOf((await open(token)).body);
    expect(removeIds).toHaveLength(MAX_ATTENDANCES);
    const { body } = await change(booking.token, { removeIds });
    expect(lineup(body)).toBe(" | ");
    expect(await rowsOf(token)).toEqual([]);
    expect(lineup((await answer(token, ana)).body.racha)).toBe("Ana | ");
  });

  it("recusa pedido vazio, campo a mais, vaga fora do limite e ID em outro formato", async () => {
    const { booking } = await list();
    const invalid: object[] = [
      {},
      { maxPlayers: 1 },
      { maxPlayers: 61 },
      { removeIds: "todos" },
      { removeIds: ["1"] },
      { removeIds: Array.from({ length: MAX_ATTENDANCES + 1 }, newId) },
      { removeIds: [crypto.randomUUID()] },
      { maxPlayers: 10, name: "X" },
    ];
    for (const patch of invalid) {
      expect(await change(booking.token, patch), JSON.stringify(patch)).toEqual(
        errorOf("invalid_input"),
      );
    }
  });

  it("não grava nada quando nada muda", async () => {
    const { booking, token } = await list();
    const id = await player(token, "A").enter();
    const [before] = await listsOf(booking.id);
    vi.setSystemTime(NOW + HOUR);
    await change(booking.token, { maxPlayers: 14 });
    await change(booking.token, { removeIds: [id] });
    expect(await listsOf(booking.id)).toEqual([before]);
  });
});

// --- Limites ---

describe("limites", () => {
  it(`com ${MAX_ATTENDANCES} nomes, não entra mais ninguém, mas quem está pode mudar`, async () => {
    const { token } = await list(60);
    await flood(token, MAX_ATTENDANCES - 1);

    // Cinco pessoas na última resposta possível: uma entra, as outras recebem o aviso.
    const inputs = Array.from({ length: 5 }, () => ({
      deviceId: crypto.randomUUID(),
      name: "Última",
      going: true,
    }));
    const responses = await Promise.all(inputs.map((input) => answer(token, input)));
    const full = errorOf("limit_reached", "Essa lista já tem 100 nomes.");
    expect(responses.filter(({ status }) => status !== 200)).toEqual(Array(4).fill(full));
    expect(await rowsOf(token)).toHaveLength(MAX_ATTENDANCES);

    // Quem entrou ainda pode desistir, e o lugar fica para quem chegar.
    const [inside, outside] = [200, ERROR_STATUS.limit_reached].map(
      (status) => inputs[responses.findIndex((response) => response.status === status)]!,
    );
    const { status, body } = await answer(token, { ...inside, going: false });
    expect([status, body.racha.declinedCount]).toEqual([200, 1]);
    expect((await answer(token, outside!)).body.racha.declinedCount).toBe(0);
    expect(await answer(token, inside!)).toEqual(full);
    expect(await rowsOf(token)).toHaveLength(MAX_ATTENDANCES);
  });

  it("recusas falsas não fecham a lista: a mais antiga cede o lugar a quem chega", async () => {
    const { token } = await list();
    await player(token, "Ana").confirm();
    await flood(token, MAX_ATTENDANCES - 1, false);
    const before = await rowsOf(token);
    expect(before).toHaveLength(MAX_ATTENDANCES);

    const beto = player(token, "Beto");
    const body = await beto.confirm();
    expect([lineup(body), body.declinedCount]).toEqual(["Ana Beto | ", MAX_ATTENDANCES - 2]);
    const after = new Set((await rowsOf(token)).map(({ id }) => id));
    expect(before.filter(({ id }) => !after.has(id)).map(({ id }) => id.slice(-3))).toEqual(["000"]);
    // Quem já está na lista muda a resposta sem tirar ninguém.
    await beto.decline();
    await beto.confirm();
    expect(await rowsOf(token)).toHaveLength(MAX_ATTENDANCES);
    // Recusa nova também entra, no lugar de outra.
    expect((await player(token, "Caio").decline()).declinedCount).toBe(MAX_ATTENDANCES - 2);
  });

  it("nome vai até 40 letras, em uma linha, e a entrada não aceita nota", async () => {
    const { token } = await list();
    const valid = { deviceId: crypto.randomUUID(), name: "A", going: true };
    const invalid: object[] = [
      { name: "x".repeat(41) },
      { name: "  " },
      { name: "A\nB" },
      { deviceId: "1" },
      { going: undefined },
      { skill: 5 },
      { confirmedAt: 0 },
    ];
    for (const data of invalid) {
      expect(await answer(token, { ...valid, ...data }), JSON.stringify(data)).toEqual(
        errorOf("invalid_input"),
      );
    }
    expect(await lineupOf(token)).toBe(" | ");
    const name = "x".repeat(40);
    expect((await answer(token, { ...valid, name })).body.racha.confirmed[0]!.name).toBe(name);
  });
});

// --- Reserva cancelada e links ---

describe("situação da reserva", () => {
  it("cancelada depois, a lista continua visível com aviso e não recebe respostas", async () => {
    const { booking, token } = await list();
    const a = player(token, "A");
    const before = await a.confirm();
    expect(before.cancelled).toBe(false);
    expect((await call("POST", `/api/public/bookings/${booking.token}/cancel`)).status).toBe(200);

    const after = { status: 200, body: { ...before, cancelled: true } };
    expect(await open(token)).toEqual(after);
    for (const deviceId of [a.deviceId, crypto.randomUUID()]) {
      for (const going of [true, false]) {
        expect(await answer(token, { deviceId, name: "B", going })).toEqual(DEAD_BOOKING);
      }
    }
    expect(await open(token)).toEqual(after);
    // Quem reservou continua achando a lista pela reserva.
    expect((await openBooking(booking.token)).body.rachaToken).toBe(token);
  });

  it("aceita resposta até o fim do jogo; depois, só mostra", async () => {
    const { booking, token } = await list();
    vi.setSystemTime(SEVEN_PM + HOUR - 1);
    await db.update(bookings).set({ status: "concluida" }).where(eq(bookings.id, booking.id));
    const body = await player(token, "Atrasado").confirm();
    expect(body.cancelled).toBe(false);

    vi.setSystemTime(SEVEN_PM + HOUR);
    const input = { deviceId: crypto.randomUUID(), name: "Tarde", going: true };
    expect(await answer(token, input)).toEqual(FINISHED);
    expect(await open(token)).toEqual({ status: 200, body });
  });

  it("um link não abre o que é do outro, e desconhecido dá o mesmo 404", async () => {
    const { booking, token } = await list();
    const input = { deviceId: crypto.randomUUID(), name: "A", going: true };
    // Com o link do grupo não dá para ver a reserva, cancelar nem criar lista.
    expect(await openBooking(token)).toEqual(NOT_FOUND);
    expect(await call("POST", `/api/public/bookings/${token}/cancel`)).toEqual(NOT_FOUND);
    expect(await create(token)).toEqual(NOT_FOUND);
    for (const unknown of [booking.token, booking.id, newId(), "1", "A".repeat(25)]) {
      expect(await open(unknown), unknown).toEqual(NOT_FOUND);
      expect(await answer(unknown, input), unknown).toEqual(NOT_FOUND);
    }
    expect(await create(newId())).toEqual(NOT_FOUND);
  });
});

// --- Privacidade ---

describe("privacidade", () => {
  it("nenhuma resposta traz aparelho, dado de quem reservou ou token da reserva", async () => {
    const booking = await book();
    const created = await create(booking.token, 2);
    const { token } = created.body;
    const inputs = ["Ana", "Bruno", "Caio", "Davi"].map((name) => ({
      deviceId: crypto.randomUUID(),
      name,
      going: name !== "Davi",
    }));
    const responses: { status: number; body: unknown }[] = [created];
    for (const input of inputs) responses.push(await answer(token, input));
    responses.push(await create(booking.token), await open(token));
    responses.push(await change(booking.token, { maxPlayers: 3, removeIds: [newId()] }));
    responses.push(await answer(token, { ...inputs[0], name: "" }));
    await releaseSlots(db, [booking.id], "cancelada", NOW);
    responses.push(await open(token), await answer(token, inputs[0]!));

    const [stored] = await listsOf(booking.id);
    const rows = await db.select().from(attendances).where(eq(attendances.rachaId, stored!.id));
    expect(rows).toHaveLength(4);
    const forbidden = [
      ...rows.map(({ deviceId }) => deviceId),
      ...["Fulano", "Secreto", "912345678", SECRET.note, "Davi"],
      ...[booking.token, booking.id, booking.txid, booking.requestId!, stored!.id],
      ...[booking.courtId, booking.owner.id, booking.owner.email],
      ...["arena@example.com", "Recebedor", "987654321", "br.gov.bcb.pix"],
    ];
    const keys = new Set<string>();
    for (const response of responses) {
      const json = JSON.stringify(response, (key, value) => {
        if (/^\D/.test(key)) keys.add(key);
        return value;
      });
      for (const value of forbidden) expect(json).not.toContain(value);
    }
    expect([...keys].sort().join(" ")).toBe(
      "arena attendanceId body cancelled code confirmed courtName declinedCount endsAt error " +
        "goalkeeper id maxPlayers message name racha slug startsAt status token waitlist",
    );
    // E a reserva não mostra quem confirmou.
    const page = JSON.stringify(await openBooking(booking.token));
    for (const { name, deviceId } of inputs) {
      expect(page).not.toContain(name);
      expect(page).not.toContain(deviceId);
    }
  });

  it("nome, aparelho e tokens não vão para o log, nem com o banco falhando", async () => {
    const output: unknown[] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...args) => void output.push(...args));
    }
    const { booking, token } = await list();
    const another = await book();
    const input = { deviceId: crypto.randomUUID(), name: "Jogador Discreto", going: true };
    expect((await answer(token, input)).status).toBe(200);
    await open(token);
    expect(output).toEqual([]);

    await db.run(sql`create trigger falha before insert on attendances
      begin select raise(abort, 'falha simulada'); end`);
    await db.run(sql`create trigger falha_2 before insert on rachas
      begin select raise(abort, 'falha simulada'); end`);
    try {
      const failure = errorOf("internal_error");
      expect(await answer(token, input)).toEqual(failure);
      expect(await create(another.token)).toEqual(failure);
    } finally {
      await db.run(sql`drop trigger falha`);
      await db.run(sql`drop trigger falha_2`);
    }
    const logged = output
      .map((item) => (item instanceof Error ? `${item.stack} ${String(item.cause)}` : String(item)))
      .join("\n");
    expect(logged).toContain("falha simulada");
    const secrets = ["Discreto", input.deviceId, token, booking.token, another.token];
    for (const value of secrets) expect(logged).not.toContain(value);
  });
});
