import { describe, expect, it } from "vitest";
import {
  availableStarts,
  bookingMessage,
  firstName,
  freeHoursMessage,
} from "../../src/schedule";
import type { Interval } from "../../src/schedule";
import { at, between } from "./helpers";

const FRIDAY = "2026-12-25";
const URL = "https://exemplo.com/q/arena-teste";

const startsWith = (busy: Interval[]) =>
  availableStarts({
    openingHours: [{ weekday: 5, start: "18:00", end: "01:00" }],
    busy,
    date: FRIDAY,
    durationMinutes: 60,
    now: at("2026-12-25 17:40"),
  });

describe("freeHoursMessage", () => {
  const message = (busyPerCourt: Interval[][], today = FRIDAY) =>
    freeHoursMessage({
      arenaName: "Arena Teste",
      date: FRIDAY,
      today,
      courts: busyPerCourt.map((busy, i) => ({ name: `Quadra ${i + 1}`, starts: startsWith(busy) })),
      url: URL,
    });

  it("junta os horários seguidos e passa da meia-noite", () => {
    expect(message([[between("2026-12-25 20:00", "2026-12-25 21:30")]])).toBe(
      `*Horários livres hoje, sex., 25/12*\nArena Teste\n\n18h às 20h\n21h30 às 1h\n\nReserve pelo link:\n${URL}`,
    );
  });

  it("dá uma linha para cada quadra e pula a lotada", () => {
    const full = [between("2026-12-25 18:00", "2026-12-26 01:00")];
    const text = message([[between("2026-12-25 19:00", "2026-12-25 23:00")], full, []], "2026-12-24");
    expect(text).toContain("*Horários livres sex., 25/12*");
    expect(text).toContain("Quadra 1: 18h às 19h, 23h às 1h\nQuadra 3: 18h às 1h\n");
    expect(text).not.toContain("Quadra 2");
  });

  it("não oferece o buraco em que não cabe uma hora", () => {
    const busy = [
      between("2026-12-25 18:30", "2026-12-25 20:00"),
      between("2026-12-25 21:00", "2026-12-26 01:00"),
    ];
    expect(message([busy])).toContain("\n\n20h às 21h\n\n");
  });

  it("sem horário livre, convida para outro dia", () => {
    expect(message([[between("2026-12-25 18:00", "2026-12-26 01:00")]])).toBe(
      `Arena Teste: sem horário livre hoje, sex., 25/12.\n\nVeja outros dias:\n${URL}`,
    );
  });
});

describe("bookingMessage", () => {
  const input = {
    customerName: "Tiago Nunes",
    arenaName: "Arena Teste",
    courtName: "Quadra 1",
    ...between("2026-12-25 23:30", "2026-12-26 01:00"),
    url: "https://exemplo.com/reserva/abc",
  };

  it("diz o que aconteceu, quando e onde, com o link no fim", () => {
    expect(bookingMessage({ ...input, status: "confirmada" })).toBe(
      "Oi, Tiago. Sua reserva está confirmada:\nsex., 25/12, 23h30 às 1h, Quadra 1, Arena Teste.\n\n" +
        "Os detalhes estão aqui:\nhttps://exemplo.com/reserva/abc",
    );
  });

  it.each(["recusada", "cancelada"] as const)("fala da devolução na %s", (status) => {
    const text = bookingMessage({ ...input, status });
    expect(text).toContain("combinarmos a devolução");
    expect(text.endsWith(input.url)).toBe(true);
  });
});

it("chama pelo primeiro nome", () => {
  expect(firstName("  Maria Fernanda de Albuquerque ")).toBe("Maria");
  expect(firstName("Zé")).toBe("Zé");
  expect(firstName("⚽ João, do vôlei")).toBe("João");
  expect(firstName("Ana-Clara D'Ávila")).toBe("Ana-Clara");
  expect(firstName("D'Ávila")).toBe("D'Ávila");
  expect(firstName("⚽")).toBe("⚽");
});

it("nome que é link não chega clicável à mensagem que a quadra manda", () => {
  expect(firstName("golpe.example/pix")).toBe("golpe");
  expect(firstName("https://golpe.example")).toBe("https");
  expect(firstName("pix@golpe.example")).toBe("pix");
});
