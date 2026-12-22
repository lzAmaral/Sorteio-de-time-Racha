import { expect } from "vitest";
import { localToUtc, ScheduleError } from "../../src/schedule";
import type { Interval, ScheduleErrorCode } from "../../src/schedule";

/** "2026-12-25 19:00" no relógio da quadra → instante UTC. */
export function at(local: string, timeZone?: string): number {
  const [date, time] = local.split(" ");
  return localToUtc({ date: date!, time: time! }, timeZone);
}

export function between(start: string, end: string, timeZone?: string): Interval {
  return { startsAt: at(start, timeZone), endsAt: at(end, timeZone) };
}

/** Confere que a chamada lança `ScheduleError` com o código esperado. */
export function expectCode(run: () => unknown, code: ScheduleErrorCode): void {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ScheduleError);
    expect((error as ScheduleError).code).toBe(code);
    return;
  }
  expect.unreachable(`deveria ter lançado ${code}`);
}
