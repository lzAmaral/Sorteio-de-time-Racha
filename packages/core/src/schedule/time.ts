import { ScheduleError } from "./errors";
import type { Interval, LocalDateTime, Weekday } from "./types";

/** Fuso usado quando a quadra não informa outro. */
export const DEFAULT_TIME_ZONE = "America/Sao_Paulo";

export const MINUTE_MS = 60_000;
export const DAY_MINUTES = 24 * 60;
const DAY_MS = DAY_MINUTES * MINUTE_MS;

// Por dentro, a hora local vira "wall": os milissegundos que ela teria se o relógio
// da quadra fosse UTC. Somar dias e minutos fica exato, sem depender de fuso.

/**
 * Instante UTC → data e hora no relógio da quadra. Sempre tem resposta única.
 * Segundos são descartados.
 */
export function utcToLocal(
  instant: number,
  timeZone: string = DEFAULT_TIME_ZONE,
): LocalDateTime {
  assertInstant(instant);
  const iso = new Date(wallAt(instant, timeZone)).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/**
 * Data e hora no relógio da quadra → instante UTC.
 *
 * Com horário de verão, uma hora local pode não existir ou acontecer duas vezes:
 * - inexistente (relógio adiantado): lança `ScheduleError` com `hora-inexistente`,
 *   para ninguém reservar 00:30 e receber 01:30 sem saber;
 * - repetida (relógio atrasado): vale a **primeira** passagem.
 */
export function localToUtc(
  local: LocalDateTime,
  timeZone: string = DEFAULT_TIME_ZONE,
): number {
  const wall = parseDate(local.date) + parseTime(local.time) * MINUTE_MS;
  const instant = findInstant(wall, timeZone);
  if (instant === null) throw new ScheduleError("hora-inexistente");
  return instant;
}

/**
 * O dia local inteiro em UTC, da meia-noite à meia-noite seguinte. Serve para
 * buscar no banco o que acontece em um dia. Dura 23h ou 25h quando o relógio muda.
 */
export function localDayInterval(
  date: string,
  timeZone: string = DEFAULT_TIME_ZONE,
): Interval {
  return {
    startsAt: boundaryToUtc(date, 0, timeZone),
    endsAt: boundaryToUtc(date, DAY_MINUTES, timeZone),
  };
}

/** Soma dias (ou subtrai, se negativo) a uma data "AAAA-MM-DD". */
export function addDays(date: string, days: number): string {
  return new Date(parseDate(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Dia da semana de uma data "AAAA-MM-DD": 0 = domingo … 6 = sábado. */
export function weekdayOf(date: string): Weekday {
  return new Date(parseDate(date)).getUTCDay() as Weekday;
}

/**
 * Limite de faixa (minutos desde a meia-noite de `date`, podendo passar de 24h) → UTC.
 *
 * Diferente de `localToUtc`, nunca falha: limite em hora inexistente vai para o
 * primeiro instante que existe depois dela. Assim a quadra que fecha 00:30 fecha
 * quando o relógio pula, e faixas coladas continuam coladas.
 */
export function boundaryToUtc(date: string, minutes: number, timeZone: string): number {
  let wall = parseDate(date) + minutes * MINUTE_MS;
  for (;;) {
    const instant = findInstant(wall, timeZone);
    if (instant !== null) return instant;
    wall += 30 * MINUTE_MS;
  }
}

/** "HH:MM" → minutos desde a meia-noite. */
export function parseTime(time: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) throw new ScheduleError("hora-invalida");
  return Number(match[1]) * 60 + Number(match[2]);
}

export function assertInstant(instant: number): void {
  if (!Number.isSafeInteger(instant)) throw new ScheduleError("instante-invalido");
}

/** Meia-noite da data, em "wall". Recusa datas que não existem, como 30/02. */
function parseDate(date: string): number {
  const wall = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) : NaN;
  if (Number.isNaN(wall) || new Date(wall).toISOString().slice(0, 10) !== date) {
    throw new ScheduleError("data-invalida");
  }
  return wall;
}

/** Primeiro instante em que o relógio local marca `wall`; null se nunca marca. */
function findInstant(wall: number, timeZone: string): number | null {
  // Um dia de folga para cada lado cobre qualquer fuso e pega a mudança de relógio.
  const before = wall - offsetAt(wall - DAY_MS, timeZone);
  const after = wall - offsetAt(wall + DAY_MS, timeZone);
  if (before === after) return before;
  const instants = [before, after].filter((i) => wallAt(i, timeZone) === wall);
  return instants.length > 0 ? Math.min(...instants) : null;
}

function offsetAt(instant: number, timeZone: string): number {
  return wallAt(instant, timeZone) - instant;
}

function wallAt(instant: number, timeZone: string): number {
  const key = `${timeZone} ${instant}`;
  const known = walls.get(key);
  if (known !== undefined) return known;

  const parts: Record<string, number> = {};
  for (const { type, value } of formatterFor(timeZone).formatToParts(instant)) {
    parts[type] = Number(value);
  }
  const wall = Date.UTC(
    parts.year!,
    parts.month! - 1,
    parts.day!,
    parts.hour!,
    parts.minute!,
    parts.second!,
  );
  if (walls.size >= MAX_WALLS) walls.clear();
  walls.set(key, wall);
  return wall;
}

// Calcular o preço de cada horário de um dia converte os mesmos poucos instantes centenas de
// vezes, e essa conversão é quase todo o custo. O cache não muda resultado.
const walls = new Map<string, number>();
/** Vários dias de horários; o teto só evita crescer sem fim em um processo longo. */
const MAX_WALLS = 2_000;

// Criar um DateTimeFormat custa muito mais que usá-lo; o cache não muda resultado.
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
      });
    } catch {
      throw new ScheduleError("fuso-invalido");
    }
    formatters.set(timeZone, formatter);
  }
  return formatter;
}
