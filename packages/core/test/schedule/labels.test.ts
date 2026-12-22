import { expect, it } from "vitest";
import { formatDate, formatTime, formatWeekdays } from "../../src/schedule";
import type { Weekday } from "../../src/schedule";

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
