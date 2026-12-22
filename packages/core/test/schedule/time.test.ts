import { describe, expect, it } from "vitest";
import {
  addDays,
  localDayInterval,
  localToUtc,
  utcToLocal,
  weekdayOf,
} from "../../src/schedule";
import { at, expectCode } from "./helpers";

const utc = (iso: string) => Date.parse(iso);

describe("conversão local ↔ UTC", () => {
  it("usa Brasília por padrão, inclusive na virada de mês e de ano", () => {
    expect(at("2026-12-31 22:30")).toBe(utc("2027-01-01T01:30:00Z"));
    expect(utcToLocal(utc("2027-01-01T01:30:00Z"))).toEqual({
      date: "2026-12-31",
      time: "22:30",
    });
    expect(utcToLocal(utc("2027-02-01T03:00:00Z"))).toEqual({
      date: "2027-02-01",
      time: "00:00",
    });
  });

  it("respeita os outros fusos do Brasil", () => {
    const instant = utc("2026-12-25T22:00:00Z");
    const timeIn = (zone: string) => utcToLocal(instant, zone).time;
    expect(timeIn("America/Noronha")).toBe("20:00");
    expect(timeIn("America/Sao_Paulo")).toBe("19:00");
    expect(timeIn("America/Manaus")).toBe("18:00");
    expect(timeIn("America/Rio_Branco")).toBe("17:00");
    expect(at("2026-12-25 18:00", "America/Manaus")).toBe(instant);
  });

  it("hora inexistente (relógio adiantado) é erro explícito", () => {
    // 04/11/2018: 00:00 virou 01:00 em Brasília.
    expectCode(() => at("2018-11-04 00:00"), "hora-inexistente");
    expectCode(() => at("2018-11-04 00:30"), "hora-inexistente");
    expect(at("2018-11-04 01:00")).toBe(utc("2018-11-04T03:00:00Z"));
    expect(at("2018-11-03 23:30")).toBe(utc("2018-11-04T02:30:00Z"));
  });

  it("hora repetida (relógio atrasado) usa a primeira passagem", () => {
    // 18/02/2018: 00:00 voltou para 23:00 do dia 17 em Brasília.
    expect(at("2018-02-17 23:30")).toBe(utc("2018-02-18T01:30:00Z"));
    const second = utc("2018-02-18T02:30:00Z");
    expect(utcToLocal(second)).toEqual({ date: "2018-02-17", time: "23:30" });
    expect(at("2018-02-18 00:00")).toBe(utc("2018-02-18T03:00:00Z"));
  });

  it("vale para mudança de relógio no meio da madrugada", () => {
    const zone = "America/New_York";
    expectCode(() => at("2026-03-08 02:30", zone), "hora-inexistente");
    expect(at("2026-11-01 01:30", zone)).toBe(utc("2026-11-01T05:30:00Z"));
  });

  it("ida e volta preserva o instante", () => {
    for (let hour = 0; hour < 24 * 400; hour += 7) {
      const instant = utc("2026-01-01T00:00:00Z") + hour * 3_600_000;
      expect(localToUtc(utcToLocal(instant))).toBe(instant);
    }
  });

  it("recusa entrada inválida com código", () => {
    expectCode(() => at("2026-02-30 10:00"), "data-invalida");
    expectCode(() => at("25/12/2026 10:00"), "data-invalida");
    expectCode(() => at("2026-12-25 24:00"), "hora-invalida");
    expectCode(() => at("2026-12-25 7:00"), "hora-invalida");
    expectCode(() => at("2026-12-25 10:00", "Brasil/Lugar"), "fuso-invalido");
    expectCode(() => utcToLocal(NaN), "instante-invalido");
  });
});

describe("localDayInterval", () => {
  const hours = (date: string) => {
    const { startsAt, endsAt } = localDayInterval(date);
    return (endsAt - startsAt) / 3_600_000;
  };

  it("vai da meia-noite à meia-noite seguinte", () => {
    expect(localDayInterval("2026-12-31")).toEqual({
      startsAt: utc("2026-12-31T03:00:00Z"),
      endsAt: utc("2027-01-01T03:00:00Z"),
    });
  });

  it("tem 23h ou 25h quando o relógio muda", () => {
    expect(hours("2018-11-04")).toBe(23);
    expect(hours("2018-02-17")).toBe(25);
  });
});

describe("datas", () => {
  it("addDays vira mês, ano e ano bissexto", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });

  it("weekdayOf começa no domingo", () => {
    expect(weekdayOf("2026-12-27")).toBe(0);
    expect(weekdayOf("2026-12-26")).toBe(6);
  });
});
