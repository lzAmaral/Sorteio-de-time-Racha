import { describe, expect, it } from "vitest";
import {
  formatClosing,
  formatDate,
  formatDay,
  formatLongDate,
  formatTime,
  formatTimeRange,
  formatWeekdays,
  formatWeekly,
} from "../../src/schedule";
import type { Weekday } from "../../src/schedule";
import { between } from "./helpers";

it("escreve a hora como se fala", () => {
  expect(["18:00", "19:30", "00:00", "01:00", "00:30"].map(formatTime)).toEqual([
    "18h",
    "19h30",
    "0h",
    "1h",
    "0h30",
  ]);
});

it("escreve a data com o dia da semana", () => {
  expect(formatDate("2026-12-23")).toBe("qua., 23/12");
  expect(formatDate("2027-01-03")).toBe("dom., 03/01");
});

it("escreve a data por extenso", () => {
  expect(formatLongDate("2026-12-23")).toBe("quarta, 23 de dezembro");
  expect(formatLongDate("2027-03-01")).toBe("segunda, 1 de março");
});

it.each<[Weekday[], string]>([
  [[0, 1, 2, 3, 4, 5, 6], "todos os dias"],
  [[1, 2, 3, 4, 5], "seg. a sex."],
  [[0, 6], "sáb. e dom."],
  [[6], "sábado"],
  [[1, 3], "seg. e qua."],
  [[5, 6, 0], "sex. a dom."],
  [[1, 2, 3, 5], "seg. a qua. e sex."],
  [[1, 3, 5], "seg., qua. e sex."],
  [[0, 1, 2, 3], "seg. a qua. e dom."],
  [[], ""],
])("escreve os dias %j", (weekdays, label) => {
  expect(formatWeekdays(weekdays)).toBe(label);
});

it("chama hoje e amanhã pelo nome", () => {
  const today = "2026-12-31";
  expect(["2026-12-30", today, "2027-01-01", "2027-01-02"].map((date) => formatDay(date, today))).toEqual([
    "qua., 30/12",
    "hoje",
    "amanhã",
    "sáb., 02/01",
  ]);
});

it("escreve do início ao fim, passando da meia-noite", () => {
  expect(formatTimeRange(between("2026-12-25 23:30", "2026-12-26 01:00"))).toBe("23h30 às 1h");
});

it("fala do horário fixo com o gênero certo", () => {
  expect(([3, 6, 0] as const).map(formatWeekly)).toEqual(["toda quarta", "todo sábado", "todo domingo"]);
});

describe("formatClosing", () => {
  it("concorda com a hora", () => {
    expect(formatClosing("23:00")).toBe("até as 23h");
    expect(formatClosing("22:30")).toBe("até as 22h30");
    expect(formatClosing("01:00")).toBe("até a 1h");
    expect(formatClosing("00:00")).toBe("até a meia-noite");
    expect(formatClosing("00:30")).toBe("até as 0h30");
  });
});
