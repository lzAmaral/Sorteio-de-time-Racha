import { describe, expect, it } from "vitest";
import {
  addDays,
  availableStarts,
  courtDay,
  dayStarts,
  formatTimeRange,
  localDayInterval,
  longestDuration,
  operatingDateOf,
  summarizePeriods,
} from "../../src/schedule";
import type { Interval, OpeningHours, Weekday } from "../../src/schedule";
import { seededRng } from "../../src/random";
import { at, between } from "./helpers";

// 25/12/2026 é sexta (5); 26 é sábado (6).
const FRIDAY = "2026-12-25";
const SATURDAY = "2026-12-26";

const day = (weekday: Weekday, start: string, end: string): OpeningHours => ({
  weekday,
  start,
  end,
});
const NIGHTS = [day(5, "18:00", "01:00"), day(6, "18:00", "01:00")];
const ranges = (intervals: readonly Interval[]) => intervals.map((range) => formatTimeRange(range));

describe("operatingDateOf", () => {
  const dateOf = (local: string, openingHours = NIGHTS) =>
    operatingDateOf({ openingHours, startsAt: at(local) });

  it("põe a madrugada na noite em que a quadra abriu", () => {
    expect(dateOf("2026-12-25 23:30")).toBe(FRIDAY);
    expect(dateOf("2026-12-26 00:00")).toBe(FRIDAY);
    expect(dateOf("2026-12-26 00:30")).toBe(FRIDAY);
  });

  it("deixa no dia do calendário o que está fora do funcionamento", () => {
    expect(dateOf("2026-12-26 01:00")).toBe(SATURDAY);
    expect(dateOf("2026-12-26 10:00")).toBe(SATURDAY);
    // Na quinta a quadra não abriu: 0h30 de sexta não é da noite de ninguém.
    expect(dateOf("2026-12-25 00:30")).toBe(FRIDAY);
    expect(dateOf("2026-12-26 00:30", [])).toBe(SATURDAY);
  });

  it("não puxa para a véspera em quadra 24 horas", () => {
    const always = [day(5, "00:00", "00:00"), day(6, "00:00", "00:00")];
    expect(dateOf("2026-12-26 00:00", always)).toBe(SATURDAY);
  });

  it("concorda com `availableStarts` em qualquer funcionamento", () => {
    const rng = seededRng(7);
    const time = (block: number) =>
      `${String(Math.floor(block / 2) % 24).padStart(2, "0")}:${block % 2 ? "30" : "00"}`;
    for (let i = 0; i < 200; i++) {
      // Abre das 6h às 20h e fecha de 1h a 9h depois: às vezes passa da meia-noite.
      const openingHours = ([4, 5, 6] as const).map((weekday) => {
        const start = 12 + Math.floor(rng() * 28);
        return day(weekday, time(start), time(start + 2 + Math.floor(rng() * 17)));
      });
      const starts = availableStarts({
        openingHours,
        busy: [],
        date: FRIDAY,
        durationMinutes: 30,
        now: 0,
      }).map(({ startsAt }) => startsAt);
      const { startsAt: first } = localDayInterval(FRIDAY);
      for (let block = 0; block < 72; block++) {
        const startsAt = first + block * 30 * 60_000;
        const isOfFriday = operatingDateOf({ openingHours, startsAt }) === FRIDAY;
        // Fora do funcionamento, o dia é o do calendário.
        if (starts.includes(startsAt)) expect(isOfFriday).toBe(true);
        else if (block >= 48) expect(isOfFriday).toBe(false);
      }
    }
  });
});

describe("courtDay", () => {
  const free = (busy: Interval[], openingHours = NIGHTS) =>
    ranges(courtDay({ openingHours, busy, date: FRIDAY }).free);

  it("corta o dia livre de hora em hora, até a madrugada", () => {
    expect(free([])).toEqual([
      "18h às 19h",
      "19h às 20h",
      "20h às 21h",
      "21h às 22h",
      "22h às 23h",
      "23h às 0h",
      "0h às 1h",
    ]);
  });

  it("recomeça a conta depois de cada reserva e junta a meia hora que sobra", () => {
    const busy = [between("2026-12-25 19:30", "2026-12-25 21:00")];
    expect(free(busy)).toEqual(["18h às 19h30", "21h às 22h", "22h às 23h", "23h às 0h", "0h às 1h"]);
  });

  it("mostra o buraco de 30 minutos", () => {
    const busy = [
      between("2026-12-25 18:30", "2026-12-25 22:00"),
      between("2026-12-25 22:30", "2026-12-26 01:00"),
    ];
    expect(free(busy)).toEqual(["18h às 18h30", "22h às 22h30"]);
  });

  it("não mostra buraco em dia lotado nem em dia fechado", () => {
    expect(free([between("2026-12-25 17:00", "2026-12-26 02:00")])).toEqual([]);
    expect(courtDay({ openingHours: NIGHTS, busy: [], date: "2026-12-24" })).toEqual({
      open: [],
      free: [],
    });
  });

  it("aceita reservas fora de ordem e a que começou na véspera", () => {
    const openingHours = [day(5, "00:00", "03:00")];
    const busy = [
      between("2026-12-25 02:00", "2026-12-25 03:00"),
      between("2026-12-24 23:00", "2026-12-25 01:00"),
    ];
    expect(free(busy, openingHours)).toEqual(["1h às 2h"]);
  });

  it("junta faixas coladas e respeita a pausa", () => {
    const openingHours = [day(5, "08:00", "10:00"), day(5, "10:00", "12:00"), day(5, "14:00", "15:00")];
    expect(ranges(courtDay({ openingHours, busy: [], date: FRIDAY }).open)).toEqual([
      "8h às 12h",
      "14h às 15h",
    ]);
  });
});

describe("summarizePeriods", () => {
  const openingHours = [day(5, "08:00", "01:00")];
  const summary = (now: string, busyPerCourt: Interval[][] = [[]]) =>
    summarizePeriods(
      busyPerCourt.map((busy) => courtDay({ openingHours, busy, date: FRIDAY })),
      { date: FRIDAY, now: at(now) },
    );

  it("soma as quadras em cada período e conta a madrugada como noite", () => {
    expect(summary("2026-12-24 12:00", [[], [between("2026-12-25 18:00", "2026-12-26 01:00")]])).toEqual([
      { period: "manha", free: 8, firstFreeAt: at("2026-12-25 08:00") },
      { period: "tarde", free: 12, firstFreeAt: at("2026-12-25 12:00") },
      { period: "noite", free: 7, firstFreeAt: at("2026-12-25 18:00") },
    ]);
  });

  it("tira o que já passou", () => {
    expect(summary("2026-12-25 16:10")).toEqual([
      { period: "tarde", free: 1, firstFreeAt: at("2026-12-25 17:00") },
      { period: "noite", free: 7, firstFreeAt: at("2026-12-25 18:00") },
    ]);
    expect(summary("2026-12-26 01:00")).toEqual([]);
  });

  it("diz que está lotado, e não fechado", () => {
    expect(summary("2026-12-25 18:00", [[between("2026-12-25 18:00", "2026-12-26 01:00")]])).toEqual([
      { period: "noite", free: 0, firstFreeAt: null },
    ]);
    expect(summarizePeriods([{ open: [], free: [] }], { date: FRIDAY, now: 0 })).toEqual([]);
  });

  it("não conta o buraco em que não cabe uma hora", () => {
    const busy = [
      between("2026-12-25 18:30", "2026-12-26 01:00"),
      between("2026-12-25 08:00", "2026-12-25 18:00"),
    ];
    expect(summary("2026-12-24 12:00", [busy]).at(-1)).toEqual({
      period: "noite",
      free: 0,
      firstFreeAt: null,
    });
  });
});

describe("dayStarts", () => {
  it("separa o que está aberto do que está fora do funcionamento", () => {
    const { open, closed } = dayStarts({ openingHours: NIGHTS, date: FRIDAY });
    expect(open).toHaveLength(14);
    expect(open[0]).toEqual({ startsAt: at("2026-12-25 18:00"), date: FRIDAY, time: "18:00" });
    expect(open.at(-1)).toEqual({ startsAt: at("2026-12-26 00:30"), date: SATURDAY, time: "00:30" });
    expect(closed[0]!.time).toBe("00:00");
    expect(closed.at(-1)!.time).toBe("17:30");
  });

  it("não repete no sábado a madrugada que é da sexta", () => {
    const { closed } = dayStarts({ openingHours: NIGHTS, date: SATURDAY });
    expect(closed[0]!.time).toBe("01:00");
  });

  it("dá o dia inteiro em dia fechado", () => {
    const { open, closed } = dayStarts({ openingHours: NIGHTS, date: "2026-12-24" });
    expect(open).toEqual([]);
    expect(closed).toHaveLength(48);
  });

  it("cada meia hora da semana aparece uma vez só", () => {
    const all = Array.from({ length: 7 }, (_, i) =>
      dayStarts({ openingHours: NIGHTS, date: addDays("2026-12-21", i) }),
    ).flatMap(({ open, closed }) => [...open, ...closed].map(({ startsAt }) => startsAt));
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(7 * 48);
  });
});

describe("longestDuration", () => {
  const busy = [between("2026-12-25 20:30", "2026-12-25 22:00")];

  it("vai até a próxima reserva", () => {
    expect(longestDuration(at("2026-12-25 19:00"), busy)).toBe(90);
    expect(longestDuration(at("2026-12-25 22:00"), busy)).toBe(24 * 60);
    expect(longestDuration(at("2026-12-25 19:00"), [])).toBe(24 * 60);
  });

  it("é zero em cima de outra", () => {
    expect(longestDuration(at("2026-12-25 20:30"), busy)).toBe(0);
    expect(longestDuration(at("2026-12-25 21:30"), busy)).toBe(0);
  });
});
