import { BOOKING_STATUSES } from "@racha/core";
import { describe, expect, it } from "vitest";
import * as z from "zod";
import * as contracts from "../src";
import type { Endpoint } from "../src";
import { personName, text } from "../src/common";

const ID = "0123456789abcdefghijklmno";
const requestId = "7f3c1f0e-2a4b-4c5d-8e6f-0123456789ab";
const SEVEN_PM = Date.UTC(2027, 0, 6, 22);

/** Mensagem do primeiro erro, ou "ok". */
const problem = (schema: { safeParse: (value: unknown) => unknown }, value: unknown) => {
  const result = schema.safeParse(value) as {
    success: boolean;
    error?: { issues: { path: PropertyKey[]; message: string }[] };
  };
  const issue = result.error?.issues[0];
  return issue ? `${issue.path.join(".")}: ${issue.message}` : "ok";
};

const endpoints = Object.values<unknown>(contracts).filter(
  (value): value is Endpoint =>
    typeof value === "object" && value !== null && "path" in value && "access" in value,
);

it("cobre a tabela de rotas da arquitetura", () => {
  // `/api/auth/*` fica de fora: é do better-auth.
  expect(endpoints.map(({ method, path }) => `${method} ${path}`).sort()).toEqual(
    [
      "GET /api/health",
      "GET /api/arenas",
      "POST /api/arenas",
      "GET /api/arenas/:id",
      "PATCH /api/arenas/:id",
      "POST /api/arenas/:id/courts",
      "PATCH /api/courts/:id",
      "DELETE /api/courts/:id",
      "POST /api/arenas/:id/publish",
      "GET /api/public/arenas/:slug",
      "GET /api/public/arenas/:slug/availability",
      "POST /api/public/arenas/:slug/bookings",
      "GET /api/public/bookings/:token",
      "POST /api/public/bookings/:token/cancel",
      "GET /api/arenas/:id/bookings",
      "POST /api/arenas/:id/bookings",
      "PATCH /api/bookings/:id",
      "POST /api/arenas/:id/recurring-bookings",
      "DELETE /api/recurring-bookings/:id",
      "POST /api/public/bookings/:token/racha",
      "PATCH /api/public/bookings/:token/racha",
      "GET /api/public/rachas/:token",
      "PUT /api/public/rachas/:token/attendance",
      "POST /api/billing/purchases",
      "GET /api/billing/purchases/:id",
      "POST /api/billing/webhook",
      "POST /api/events",
    ].sort(),
  );
});

it("rota fora de /api/public só é aberta se estiver nesta lista", () => {
  const open = endpoints
    .filter(({ access, path }) => typeof access === "string" && access !== "account" && !path.startsWith("/api/public/"))
    .map(({ path, access }) => `${path} ${access}`);
  expect(open.sort()).toEqual([
    "/api/billing/webhook signed",
    "/api/events public",
    "/api/health public",
  ]);
});

describe("privacidade", () => {
  const PRIVATE = ["customerName", "customerPhone", "note", "phone", "deviceId", "skill"];

  const publicArena = {
    slug: "arena-teste",
    name: "Arena Teste",
    city: "São Paulo",
    address: null,
    cancellationPolicy: null,
    holdMinutes: 60,
    acceptingBookings: true,
    courts: [{ id: ID, name: "Society" }],
  };
  const start = {
    startsAt: SEVEN_PM,
    endsAt: SEVEN_PM + 3_600_000,
    date: "2027-01-06",
    time: "19:00",
    priceCents: 12_000,
  };
  const availability = (extra = {}) => ({
    date: "2027-01-06",
    durationMinutes: 60,
    bookableFrom: start.startsAt,
    courts: [
      {
        courtId: ID,
        open: [{ startsAt: start.startsAt, endsAt: start.endsAt }],
        starts: [{ ...start, ...extra }],
      },
    ],
  });

  it("página e disponibilidade recusam qualquer dado de quem reservou", () => {
    expect(problem(contracts.publicArena, publicArena)).toBe("ok");
    expect(problem(contracts.availability, availability())).toBe("ok");
    for (const field of [...PRIVATE, "whatsapp", "pix"]) {
      const extra = { [field]: "x" };
      expect(problem(contracts.publicArena, { ...publicArena, ...extra })).not.toBe("ok");
      const court = { ...publicArena.courts[0], ...extra };
      expect(problem(contracts.publicArena, { ...publicArena, courts: [court] })).not.toBe("ok");
      expect(problem(contracts.availability, availability(extra))).not.toBe("ok");
    }
  });

  it("nenhuma resposta pública declara dado pessoal, em nenhum nível", () => {
    const fields = (schema: unknown): string[] =>
      typeof schema === "object" && schema !== null
        ? Object.entries(schema).flatMap(([key, value]) =>
            key === "properties"
              ? Object.entries(value as object).flatMap(([name, inner]) => [name, ...fields(inner)])
              : fields(value),
          )
        : [];
    const open = endpoints.filter(({ access }) => access === "public");
    expect(open.length).toBeGreaterThan(8);
    for (const { path, response } of open) {
      const declared = fields(z.toJSONSchema(response));
      expect(declared.length, path).toBeGreaterThan(0);
      for (const field of PRIVATE) expect(declared, path).not.toContain(field);
    }
  });
});

describe("cadastro da quadra", () => {
  const range = { weekday: 5, start: "18:00", end: "01:00" };
  const court = {
    requestId,
    name: " Society ",
    openingHours: [range],
    priceRules: [{ ...range, centsPerHour: 12_000 }],
  };

  it("usa as regras do core para faixas e preços", () => {
    expect(contracts.courtInput.parse(court).name).toBe("Society");
    expect(problem(contracts.courtInput, { ...court, openingHours: [range, range] })).toBe(
      "openingHours: Há faixas de horário sobrepostas",
    );
    const priceRules = [{ ...range, centsPerHour: 0 }];
    expect(problem(contracts.courtInput, { ...court, priceRules })).toContain("priceRules: O preço");
    const outOfGrid = [{ ...range, start: "18:10" }];
    expect(problem(contracts.courtInput, { ...court, openingHours: outOfGrid })).toBe(
      "openingHours: O horário deve ser em hora cheia ou meia hora",
    );
  });

  const arena = { requestId, name: "Arena", whatsapp: "(11) 3333-4444", city: "São Paulo" };

  it("o preço mais alto aceito, na reserva mais longa, cabe no total", () => {
    const priced = (centsPerHour: number) =>
      problem(contracts.priceRules, [{ ...range, centsPerHour }]);
    expect(priced(400_000)).toBe("ok");
    expect(problem(contracts.cents, 400_000 * 24)).toBe("ok");
    expect(priced(400_001)).toContain("R$ 4.000");
  });

  it("normaliza telefone e chave Pix e preenche os padrões", () => {
    expect(
      contracts.arenaInput.parse({
        ...arena,
        pix: { key: "529.982.247-25", receiverName: "Fulano" },
      }),
    ).toEqual({
      ...arena,
      whatsapp: "+551133334444",
      pix: { key: "52998224725", keyType: "cpf", receiverName: "Fulano" },
      address: null,
      cancellationPolicy: null,
      minLeadMinutes: 0,
      holdMinutes: 60,
    });
  });

  it("explica o problema da chave Pix com a mensagem do core", () => {
    const pix = { key: "11987654321", receiverName: "Fulano" };
    expect(problem(contracts.arenaInput, { ...arena, pix })).toContain("pix.key: Esses 11 números");
    expect(problem(contracts.arenaInput, { ...arena, pix: { ...pix, keyType: "telefone" } })).toBe("ok");
  });

  it.each([
    ["11987654321", "+5511987654321"],
    ["+55 (55) 9 9999-8888", "+5555999998888"],
    ["55 3333-4444", "+555533334444"],
    ["1187654321", null],
    ["911", null],
    ["+1 212 555 0100", null],
  ])("telefone %s → %s", (raw, expected) => {
    expect(contracts.phone.safeParse(raw).data ?? null).toBe(expected);
  });

  it("alteração vazia ou com campo desconhecido é recusada", () => {
    for (const patch of [contracts.arenaPatch, contracts.courtPatch, contracts.bookingPatch]) {
      expect(problem(patch, {})).toContain("ao menos um campo");
      expect(problem(patch, { ownerId: ID })).not.toBe("ok");
    }
    // `partial()` não pode preencher padrão: apagaria o que o dono não mandou.
    expect(contracts.arenaPatch.parse({ name: "Nova" })).toEqual({ name: "Nova" });
  });
});

describe("reservas", () => {
  const request = {
    requestId,
    courtId: ID,
    startsAt: SEVEN_PM,
    durationMinutes: 60,
    customerName: "Zé",
    customerPhone: "11987654321",
  };

  it("aceita só início na grade e durações oferecidas", () => {
    expect(problem(contracts.publicBookingInput, request)).toBe("ok");
    for (const change of [
      { startsAt: SEVEN_PM + 15 * 60_000 },
      { startsAt: SEVEN_PM / 1000 },
      { startsAt: new Date(SEVEN_PM).toISOString() },
      { durationMinutes: 30 },
      { durationMinutes: 24 * 60 },
      { customerName: "x".repeat(61) },
      { customerName: "Zé\nhttp://golpe" },
      { requestId: "1" },
      { priceCents: 1 },
    ]) {
      expect(problem(contracts.publicBookingInput, { ...request, ...change })).not.toBe("ok");
    }
  });

  it("na agenda do dono, qualquer duração da grade até 24 horas", () => {
    for (const [durationMinutes, ok] of [[30, true], [1440, true], [45, false], [1470, false]]) {
      const result = problem(contracts.manualBookingInput, { ...request, durationMinutes });
      expect(result === "ok", String(durationMinutes)).toBe(ok);
    }
  });

  it("limita o período da agenda e do horário fixo", () => {
    const agenda = (from: string, until: string) => problem(contracts.agendaQuery, { from, until });
    expect(agenda("2027-01-01", "2027-01-31")).toBe("ok");
    expect(agenda("2027-01-01", "2027-02-01")).toBe("until: Escolha um período de até 31 dias");
    expect(agenda("2027-01-02", "2027-01-01")).not.toBe("ok");
    expect(agenda("2027-02-30", "2027-03-01")).not.toBe("ok");

    const { startsAt: _, ...rest } = request;
    const recurring = (until: string) =>
      problem(contracts.recurringBookingInput, {
        ...rest,
        weekday: 3,
        time: "19:00",
        from: "2027-01-06",
        until,
      });
    expect(recurring("2028-01-06")).toBe("ok");
    expect(recurring("2028-01-07")).toContain("366 dias");
  });

  it("horário fixo vai até 4 horas, para um só não gastar a cota do banco", () => {
    const recurring = (durationMinutes: number) =>
      problem(contracts.recurringBookingInput, {
        requestId,
        courtId: ID,
        customerName: "Escolinha",
        weekday: 3,
        time: "19:00",
        from: "2027-01-06",
        until: "2027-02-06",
        durationMinutes,
      });
    expect(recurring(240)).toBe("ok");
    expect(recurring(270)).toBe("durationMinutes: O horário fixo vai até 4 horas");
    expect(recurring(45)).toContain("múltipla de 30");
  });

  it("data absurda é erro de quem mandou, e não falha do servidor", () => {
    const manual = (startsAt: number) =>
      problem(contracts.manualBookingInput, { ...request, startsAt, durationMinutes: 1440 });
    const last = Date.UTC(2099, 11, 31);
    expect(manual(last)).toBe("ok");
    expect(manual(last + 30 * 60_000)).toContain("startsAt");
    expect(problem(contracts.instant, last + 1440 * 60_000)).toBe("ok");
    for (const date of ["9999-12-31", "2100-01-01", "1999-12-31", "0001-01-01"]) {
      expect(problem(contracts.agendaQuery, { from: date, until: date }), date).toContain(
        "Confira o ano",
      );
    }
  });

  it("a duração vem da query como texto", () => {
    const query = { date: "2027-01-06", durationMinutes: "90" };
    expect(contracts.availabilityQuery.parse(query).durationMinutes).toBe(90);
    expect(problem(contracts.availabilityQuery, { ...query, durationMinutes: "" })).not.toBe("ok");
  });

  it("o dono não pede nem vence uma reserva, só responde a ela", () => {
    const accepted = BOOKING_STATUSES.filter(
      (status) => problem(contracts.bookingPatch, { status }) === "ok",
    );
    expect(accepted).toEqual(["confirmada", "concluida", "recusada", "cancelada"]);
  });
});

describe("texto", () => {
  const name = personName(40);
  const invisible = [0x200b, 0x200e, 0x202e, 0x2066, 0x2060, 0xfeff, 0xad, 0x3164, 0x2800, 0x200d];
  const char = (code: number) => String.fromCodePoint(code);

  it.each(invisible.map((code) => [code.toString(16), char(code)]))(
    "tira o caractere invisível U+%s, e só ele não vale como texto",
    (_code, hidden) => {
      expect(name.parse(`${hidden}Zé${hidden} da Silva${hidden}`)).toBe("Zé da Silva");
      expect(problem(text(40), hidden.repeat(3))).not.toBe("ok");
    },
  );

  it("mantém acento, emoji composto e bandeira", () => {
    for (const value of ["João D'Ávila-Pïnto", "Lê 👨‍👩‍👧", "Rê ❤️‍🔥 🤦🏽‍♀️ 🇧🇷", "محمد", "健"]) {
      expect(name.parse(value)).toBe(value);
    }
  });

  it("recusa quebra de linha de qualquer tipo", () => {
    for (const code of [0x0a, 0x0d, 0x85, 0x2028, 0x2029]) {
      expect(problem(name, `Zé${char(code)}Silva`), code.toString(16)).toContain("em uma linha");
    }
  });

  it("nome de quem não tem conta precisa de letra e não pode ser link", () => {
    expect(problem(name, "11 98765")).toContain("com letras");
    expect(problem(name, "⚽⚽")).toContain("com letras");
    for (const link of ["https://golpe.example/pix", "Zé HTTP://golpe", "WWW.golpe.example"]) {
      expect(problem(name, link), link).toContain("sem link");
    }
    const attendance = { deviceId: requestId, going: true };
    const request = { requestId, courtId: ID, startsAt: SEVEN_PM, durationMinutes: 60 };
    expect(problem(contracts.attendanceInput, { ...attendance, name: "www.golpe" })).toContain("link");
    const customer = { customerName: "www.golpe", customerPhone: "11987654321" };
    expect(problem(contracts.publicBookingInput, { ...request, ...customer })).toContain("link");
    // O dono escreve para si mesmo.
    expect(problem(contracts.manualBookingInput, { ...request, customerName: "10" })).toBe("ok");
  });
});

it("webhook ignora os dados pessoais que a AbacatePay manda", () => {
  const body = contracts.webhookBody.parse({
    id: "log_1",
    event: "transparent.completed",
    apiVersion: 2,
    devMode: false,
    data: {
      transparent: { id: "pix_char_1", externalId: ID, status: "PAID", amount: 9_700, url: "x" },
      customer: { name: "Fulano", taxId: "123" },
    },
  });
  expect(JSON.stringify(body)).not.toContain("Fulano");
});

it("só a tela pode enviar os eventos dela", () => {
  const event = { requestId, name: "oferta_vista", origin: "whatsapp" };
  expect(problem(contracts.usageEventInput, event)).toBe("ok");
  expect(problem(contracts.usageEventInput, { ...event, name: "mensalidade_paga" })).not.toBe("ok");
  expect(problem(contracts.usageEventInput, { ...event, phone: "11987654321" })).not.toBe("ok");
});
