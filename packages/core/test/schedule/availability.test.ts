import { describe, expect, it } from "vitest";
import {
  addDays,
  availableStarts,
  canBook,
  checkOpeningHours,
  localDayInterval,
  utcToLocal,
  weekdayOf,
} from "../../src/schedule";
import type {
  AvailabilityContext,
  Interval,
  LocalDateTime,
  OpeningHours,
  Weekday,
} from "../../src/schedule";
import { seededRng } from "../../src/random";
import { at, between, expectCode } from "./helpers";

// 25/12/2026 é sexta (5); 26 é sábado (6).
const FRIDAY = "2026-12-25";
const EARLY = at("2026-12-01 00:00");

function day(weekday: Weekday, start: string, end: string): OpeningHours {
  return { weekday, start, end };
}

function starts(
  input: Partial<AvailabilityContext> & { openingHours: OpeningHours[]; date?: string },
): string[] {
  return availableStarts({
    date: FRIDAY,
    busy: [],
    durationMinutes: 60,
    now: EARLY,
    ...input,
  }).map((s) => (s.date === (input.date ?? FRIDAY) ? s.time : `${s.date} ${s.time}`));
}

describe("availableStarts", () => {
  it("oferece de 30 em 30 minutos e só o que cabe até fechar", () => {
    const openingHours = [day(5, "18:00", "20:30")];
    expect(starts({ openingHours })).toEqual(["18:00", "18:30", "19:00", "19:30"]);
    expect(starts({ openingHours, durationMinutes: 150 })).toEqual(["18:00"]);
    expect(starts({ openingHours, durationMinutes: 180 })).toEqual([]);
  });

  it("devolve o instante UTC e o fim da reserva", () => {
    const [first] = availableStarts({
      openingHours: [day(5, "22:00", "23:00")],
      busy: [],
      date: FRIDAY,
      durationMinutes: 60,
      now: EARLY,
    });
    expect(first).toEqual({
      startsAt: Date.parse("2026-12-26T01:00:00Z"),
      endsAt: Date.parse("2026-12-26T02:00:00Z"),
      date: FRIDAY,
      time: "22:00",
    });
  });

  it("dia sem faixa está fechado", () => {
    expect(starts({ openingHours: [day(4, "08:00", "22:00")] })).toEqual([]);
    expect(starts({ openingHours: [] })).toEqual([]);
  });

  it("a madrugada pertence ao dia em que a quadra abriu", () => {
    const openingHours = [day(5, "23:00", "01:00")];
    expect(starts({ openingHours })).toEqual(["23:00", "23:30", "2026-12-26 00:00"]);
    expect(starts({ openingHours, date: "2026-12-26" })).toEqual([]);
  });

  it("vira o mês e o ano na madrugada", () => {
    const openingHours = [day(4, "23:30", "00:30")];
    expect(starts({ openingHours, date: "2026-12-31", durationMinutes: 30 })).toEqual([
      "23:30",
      "2027-01-01 00:00",
    ]);
  });

  it("reserva atravessa faixas coladas, no mesmo dia e na meia-noite", () => {
    const sameDay = [day(5, "11:00", "12:00"), day(5, "12:00", "13:00")];
    expect(starts({ openingHours: sameDay })).toEqual(["11:00", "11:30", "12:00"]);
    const midnight = [day(5, "23:00", "00:00"), day(6, "00:00", "02:00")];
    expect(starts({ openingHours: midnight })).toEqual(["23:00", "23:30"]);
  });

  it("reserva de 24h na madrugada alcança o segundo dia seguinte", () => {
    const openingHours = [
      day(5, "23:30", "01:00"),
      day(6, "01:00", "00:00"),
      day(0, "00:00", "00:30"),
    ];
    expect(starts({ openingHours, durationMinutes: 24 * 60 })).toEqual([
      "23:30",
      "2026-12-26 00:00",
      "2026-12-26 00:30",
    ]);
  });

  it("não atravessa o intervalo entre faixas separadas", () => {
    const openingHours = [day(5, "10:00", "11:30"), day(5, "12:00", "13:00")];
    expect(starts({ openingHours })).toEqual(["10:00", "10:30", "12:00"]);
  });

  it("faixas sobrepostas não repetem horário", () => {
    const openingHours = [day(5, "10:00", "12:00"), day(5, "11:00", "13:00")];
    expect(starts({ openingHours })).toEqual(["10:00", "10:30", "11:00", "11:30", "12:00"]);
  });

  it("00:00–00:00 é o dia inteiro, sem repetir a véspera", () => {
    const openingHours = [day(5, "00:00", "00:00"), day(6, "00:00", "00:00")];
    const all = starts({ openingHours });
    expect(all).toHaveLength(48);
    expect([all[0], all[47]]).toEqual(["00:00", "23:30"]);
  });

  it("reserva encostada não conflita; sobreposta sim", () => {
    const openingHours = [day(5, "18:00", "22:00")];
    const busy = [between("2026-12-25 19:00", "2026-12-25 20:00")];
    expect(starts({ openingHours, busy })).toEqual(["18:00", "20:00", "20:30", "21:00"]);
  });

  it("ocupação que atravessa a meia-noite bloqueia os dois lados", () => {
    const openingHours = [day(5, "22:00", "02:00")];
    const busy = [between("2026-12-25 23:30", "2026-12-26 00:30")];
    expect(starts({ openingHours, busy })).toEqual([
      "22:00",
      "22:30",
      "2026-12-26 00:30",
      "2026-12-26 01:00",
    ]);
  });

  it("não oferece o passado; o horário que começa agora ainda vale", () => {
    const openingHours = [day(5, "18:00", "21:00")];
    expect(starts({ openingHours, now: at("2026-12-25 19:00") })).toEqual([
      "19:00",
      "19:30",
      "20:00",
    ]);
    expect(starts({ openingHours, now: at("2026-12-25 19:00") + 1 })).toEqual([
      "19:30",
      "20:00",
    ]);
    expect(starts({ openingHours, now: at("2026-12-26 10:00") })).toEqual([]);
  });

  it("respeita a antecedência mínima", () => {
    const openingHours = [day(5, "18:00", "21:00")];
    const now = at("2026-12-25 18:00");
    expect(starts({ openingHours, now, minLeadMinutes: 90 })).toEqual(["19:30", "20:00"]);
  });

  it("segue o fuso da quadra", () => {
    const [first] = availableStarts({
      openingHours: [day(5, "18:00", "19:00")],
      busy: [],
      date: FRIDAY,
      durationMinutes: 60,
      now: EARLY,
      timeZone: "America/Manaus",
    });
    expect(first!.startsAt).toBe(Date.parse("2026-12-25T22:00:00Z"));
    expect(first!.time).toBe("18:00");
  });

  it("horário de verão: pula a hora inexistente e oferece as duas repetidas", () => {
    const now = at("2018-01-01 00:00");
    // 03/11/2018 (sábado): a meia-noite virou 01:00. Quem começa 23:30 joga 1h de
    // verdade e termina 01:30 no relógio.
    expect(
      starts({ openingHours: [day(6, "23:00", "02:00")], date: "2018-11-03", now }),
    ).toEqual(["23:00", "23:30", "2018-11-04 01:00"]);
    // 17/02/2018 (sábado): 23:00–00:00 aconteceu duas vezes.
    expect(
      starts({ openingHours: [day(6, "22:30", "00:00")], date: "2018-02-17", now }),
    ).toEqual(["22:30", "23:00", "23:30", "23:00"]);
  });

  it("não muta a entrada", () => {
    const openingHours = [day(5, "12:00", "13:00"), day(5, "11:00", "12:00")];
    const busy = [between("2026-12-25 12:00", "2026-12-25 12:30")];
    const snapshot = JSON.stringify({ openingHours, busy });
    starts({ openingHours, busy });
    expect(JSON.stringify({ openingHours, busy })).toBe(snapshot);
  });

  it("recusa parâmetro inválido com código", () => {
    const openingHours = [day(5, "18:00", "22:00")];
    for (const durationMinutes of [0, -30, 45, 24 * 60 + 30, NaN]) {
      expectCode(() => starts({ openingHours, durationMinutes }), "duracao-invalida");
    }
    expectCode(() => starts({ openingHours, now: NaN }), "instante-invalido");
    expectCode(() => starts({ openingHours, minLeadMinutes: -1 }), "antecedencia-invalida");
    expectCode(() => starts({ openingHours, date: "2026-13-01" }), "data-invalida");
    expectCode(() => starts({ openingHours, timeZone: "x" }), "fuso-invalido");
    const inverted = [between("2026-12-25 20:00", "2026-12-25 19:00")];
    expectCode(() => starts({ openingHours, busy: inverted }), "intervalo-invalido");
  });

  it("propriedade: só devolve horário livre e aberto, e não esquece nenhum", () => {
    const rng = seededRng(32);
    const pick = (n: number) => Math.floor(rng() * n);
    const clock = (halfHours: number) =>
      `${String(Math.floor(halfHours / 2)).padStart(2, "0")}:${halfHours % 2 ? "30" : "00"}`;
    const zones = ["America/Sao_Paulo", "America/Manaus", "America/Noronha"];
    const block = 30 * 60_000;
    let returned = 0;

    for (let round = 0; round < 150; round++) {
      const timeZone = zones[pick(3)]!;
      const date = addDays("2026-12-20", pick(20));
      const openingHours = Array.from({ length: 1 + pick(6) }, () => {
        const start = pick(48);
        const weekday = ((weekdayOf(date) + pick(3)) % 7) as Weekday;
        return day(weekday, clock(start), clock((start + 1 + pick(47)) % 48));
      });
      const from = localDayInterval(date, timeZone).startsAt;
      const busy: Interval[] = Array.from({ length: pick(6) }, () => {
        // Fora da grade de propósito: a ocupação pode ser qualquer intervalo.
        const startsAt = from + pick(48 * 60) * 60_000;
        return { startsAt, endsAt: startsAt + (1 + pick(180)) * 60_000 };
      });
      const durationMinutes = 30 * (1 + pick(6));
      const now = from + pick(12 * 60) * 60_000;

      // Oráculo independente: compara textos de hora local, bloco a bloco.
      const seen = new Map<number, LocalDateTime>();
      const localAt = (instant: number) => {
        const local = seen.get(instant) ?? utcToLocal(instant, timeZone);
        seen.set(instant, local);
        return local;
      };
      const covers = (range: OpeningHours, instant: number, openedYesterday: boolean) => {
        const local = localAt(instant);
        const wraps = range.end <= range.start;
        if (openedYesterday) {
          const yesterday = weekdayOf(addDays(local.date, -1));
          return range.weekday === yesterday && wraps && local.time < range.end;
        }
        return (
          range.weekday === weekdayOf(local.date) &&
          local.time >= range.start &&
          (wraps || local.time < range.end)
        );
      };
      const isOpen = (instant: number) =>
        openingHours.some((r) => covers(r, instant, false) || covers(r, instant, true));
      const isFree = (startsAt: number) => {
        const endsAt = startsAt + durationMinutes * 60_000;
        for (let t = startsAt; t < endsAt; t += block) if (!isOpen(t)) return false;
        return startsAt >= now && busy.every((b) => b.endsAt <= startsAt || b.startsAt >= endsAt);
      };
      const belongsToDate = (instant: number) => {
        const local = localAt(instant).date;
        return openingHours.some(
          (r) =>
            (local === date && covers(r, instant, false)) ||
            (local === addDays(date, 1) && covers(r, instant, true)),
        );
      };
      const expected: number[] = [];
      for (let t = from; t < from + 48 * 3_600_000; t += block) {
        if (belongsToDate(t) && isFree(t)) expected.push(t);
      }

      const context = { openingHours, busy, durationMinutes, now, timeZone };
      const found = availableStarts({ ...context, date }).map((s) => s.startsAt);
      expect(found).toEqual(expected);
      for (const startsAt of found) {
        expect(canBook({ ...context, startsAt })).toEqual({ ok: true });
      }
      returned += found.length;
    }
    expect(returned).toBeGreaterThan(500);
  });
});

describe("canBook", () => {
  const base = {
    openingHours: [day(5, "18:00", "01:00")],
    busy: [between("2026-12-25 20:00", "2026-12-25 21:00")],
    durationMinutes: 60,
    now: at("2026-12-25 18:10"),
    minLeadMinutes: 30,
  };
  const codeAt = (local: string, extra: Partial<typeof base> = {}) => {
    const result = canBook({ ...base, ...extra, startsAt: at(local) });
    return result.ok ? "ok" : result.code;
  };

  it("aprova horário livre, inclusive na madrugada", () => {
    expect(codeAt("2026-12-25 19:00")).toBe("ok");
    expect(codeAt("2026-12-25 21:00")).toBe("ok");
    expect(codeAt("2026-12-26 00:00")).toBe("ok");
  });

  it("explica cada recusa", () => {
    expect(codeAt("2026-12-25 18:00")).toBe("horario-passado");
    expect(codeAt("2026-12-25 18:30")).toBe("antecedencia-insuficiente");
    expect(codeAt("2026-12-25 19:30")).toBe("horario-ocupado");
    expect(codeAt("2026-12-26 00:30")).toBe("fora-do-funcionamento");
    expect(codeAt("2026-12-26 19:00")).toBe("fora-do-funcionamento");
  });

  it("recusa pedido malformado sem lançar erro", () => {
    expect(codeAt("2026-12-25 19:15")).toBe("fora-da-grade");
    expect(codeAt("2026-12-25 19:00", { durationMinutes: 50 })).toBe("duracao-invalida");
    expect(canBook({ ...base, startsAt: NaN })).toMatchObject({
      ok: false,
      code: "instante-invalido",
    });
  });
});

describe("checkOpeningHours", () => {
  const codeOf = (...openingHours: OpeningHours[]) => {
    const result = checkOpeningHours(openingHours);
    return result.ok ? "ok" : result.code;
  };

  it("aceita faixas coladas, madrugada e semana vazia", () => {
    expect(codeOf()).toBe("ok");
    expect(codeOf(day(5, "08:00", "12:00"), day(5, "12:00", "02:00"))).toBe("ok");
    expect(codeOf(day(6, "18:00", "02:00"), day(0, "02:00", "10:00"))).toBe("ok");
    expect(codeOf(day(1, "00:00", "00:00"))).toBe("ok");
  });

  it("aponta sobreposição, inclusive de sábado para domingo", () => {
    expect(codeOf(day(5, "08:00", "12:30"), day(5, "12:00", "14:00"))).toBe(
      "faixas-sobrepostas",
    );
    expect(codeOf(day(0, "01:00", "10:00"), day(6, "18:00", "02:00"))).toBe(
      "faixas-sobrepostas",
    );
  });

  it("aponta faixa malformada", () => {
    expect(codeOf(day(5, "18:00", "18:00"))).toBe("faixa-invalida");
    expect(codeOf(day(5, "18:15", "20:00"))).toBe("fora-da-grade");
    expect(codeOf(day(5, "18h", "20:00"))).toBe("hora-invalida");
    expect(codeOf(day(7 as Weekday, "18:00", "20:00"))).toBe("dia-invalido");
  });
});
