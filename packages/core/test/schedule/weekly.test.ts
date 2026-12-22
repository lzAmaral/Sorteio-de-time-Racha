import { describe, expect, it } from "vitest";
import { utcToLocal, weeklyOccurrences } from "../../src/schedule";
import type { Weekday } from "../../src/schedule";
import { at, between, expectCode } from "./helpers";

// 23/12/2026 é quarta (3).
const wednesday = {
  weekday: 3 as Weekday,
  time: "19:00",
  durationMinutes: 60,
  from: "2026-12-20",
  until: "2027-01-13",
  busy: [],
};

describe("weeklyOccurrences", () => {
  it("gera todas as quartas do período, inclusive na virada do ano", () => {
    const occurrences = weeklyOccurrences(wednesday);
    expect(occurrences.map((o) => o.date)).toEqual([
      "2026-12-23",
      "2026-12-30",
      "2027-01-06",
      "2027-01-13",
    ]);
    expect(occurrences[0]).toEqual({
      status: "livre",
      date: "2026-12-23",
      ...between("2026-12-23 19:00", "2026-12-23 20:00"),
    });
  });

  it("aponta o conflito, com os dados da ocupação, sem descartar a data", () => {
    const busy = [
      { id: "encostada", ...between("2026-12-23 20:00", "2026-12-23 21:00") },
      { id: "a", ...between("2026-12-30 18:00", "2026-12-30 19:30") },
      { id: "b", ...between("2026-12-30 19:30", "2026-12-30 20:30") },
    ];
    const occurrences = weeklyOccurrences({ ...wednesday, busy });
    expect(occurrences.map((o) => o.status)).toEqual(["livre", "conflito", "livre", "livre"]);
    const conflict = occurrences[1]!;
    if (conflict.status !== "conflito") return expect.unreachable();
    expect(conflict.conflicts.map((c) => c.id)).toEqual(["a", "b"]);
  });

  it("vê conflito depois da meia-noite", () => {
    const [first] = weeklyOccurrences({
      ...wednesday,
      time: "23:30",
      busy: [between("2026-12-24 00:00", "2026-12-24 01:00")],
    });
    expect(first!.status).toBe("conflito");
  });

  it("inclui as duas pontas do período e aceita período sem ocorrência", () => {
    const only = { ...wednesday, from: "2026-12-23", until: "2026-12-23" };
    expect(weeklyOccurrences(only)).toHaveLength(1);
    const none = { ...wednesday, from: "2026-12-24", until: "2026-12-29" };
    expect(weeklyOccurrences(none)).toEqual([]);
  });

  it("mantém a hora local quando muda o horário de verão", () => {
    const occurrences = weeklyOccurrences({
      ...wednesday,
      from: "2018-10-31",
      until: "2018-11-07",
    });
    const starts = occurrences.map((o) => (o.status === "livre" ? o.startsAt : NaN));
    expect(starts.map((s) => utcToLocal(s).time)).toEqual(["19:00", "19:00"]);
    expect(starts[1]! - starts[0]!).toBe((7 * 24 - 1) * 3_600_000);
  });

  it("sinaliza a data em que a hora não existe", () => {
    const occurrences = weeklyOccurrences({
      ...wednesday,
      weekday: 0,
      time: "00:30",
      from: "2018-10-28",
      until: "2018-11-11",
    });
    expect(occurrences.map((o) => o.status)).toEqual(["livre", "hora-inexistente", "livre"]);
  });

  it("segue o fuso da quadra", () => {
    const [first] = weeklyOccurrences({ ...wednesday, timeZone: "America/Rio_Branco" });
    expect(first).toMatchObject({ startsAt: at("2026-12-23 21:00") });
  });

  it("recusa parâmetro inválido com código", () => {
    const run = (extra: object) => () => weeklyOccurrences({ ...wednesday, ...extra });
    expectCode(run({ until: "2026-12-19" }), "periodo-invalido");
    expectCode(run({ until: "2026-12-32" }), "data-invalida");
    expectCode(run({ time: "19:10" }), "fora-da-grade");
    expectCode(run({ weekday: 9 }), "dia-invalido");
    expectCode(run({ durationMinutes: 20 }), "duracao-invalida");
  });
});
