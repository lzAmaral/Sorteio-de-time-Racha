import { describe, expect, it } from "vitest";
import { agendaRows, agendaSpans, courtDay, formatTimeRange, splitPast } from "../../src/schedule";
import type { AgendaRow, BookingStatus, Interval, OpeningHours } from "../../src/schedule";
import { at, between } from "./helpers";

// 25/12/2026 é sexta (5).
const FRIDAY = "2026-12-25";

interface Booking extends Interval {
  name: string;
  status: BookingStatus;
}

const booking = (
  name: string,
  start: string,
  end: string,
  status: BookingStatus = "confirmada",
): Booking => ({ name, status, ...between(start, end) });

const open = (...hours: [start: string, end: string][]): OpeningHours[] =>
  hours.map(([start, end]) => ({ weekday: 5, start, end }));

const dayOf = (openingHours: OpeningHours[], bookings: Booking[]) =>
  agendaRows({ ...courtDay({ openingHours, busy: bookings, date: FRIDAY }), bookings });

const text = (rows: readonly AgendaRow<Booking>[]) =>
  rows.map((row) => `${formatTimeRange(row)} ${row.kind === "reserva" ? row.booking.name : row.kind}`);

describe("agendaRows", () => {
  it("põe as reservas no meio dos horários livres, em ordem", () => {
    const bookings = [
      booking("Bruno", "2026-12-25 20:30", "2026-12-25 21:30", "solicitada"),
      booking("Tonho", "2026-12-25 18:00", "2026-12-25 19:00"),
    ];
    expect(text(dayOf(open(["17:00", "23:00"]), bookings))).toEqual([
      "17h às 18h livre",
      "18h às 19h Tonho",
      "19h às 20h30 livre",
      "20h30 às 21h30 Bruno",
      "21h30 às 23h livre",
    ]);
  });

  it("mostra a pausa entre duas partes do dia", () => {
    expect(text(dayOf(open(["10:00", "12:00"], ["14:00", "15:00"]), []))).toEqual([
      "10h às 11h livre",
      "11h às 12h livre",
      "12h às 14h fechado",
      "14h às 15h livre",
    ]);
  });

  it("mantém a reserva fora do funcionamento", () => {
    const early = booking("Escolinha", "2026-12-25 07:00", "2026-12-25 08:00");
    expect(text(dayOf(open(["10:00", "11:00"]), [early]))).toEqual([
      "7h às 8h Escolinha",
      "8h às 10h fechado",
      "10h às 11h livre",
    ]);
    expect(text(dayOf([], [early]))).toEqual(["7h às 8h Escolinha"]);
  });

  it("segue a noite depois da meia-noite", () => {
    const late = booking("Corujão", "2026-12-26 00:00", "2026-12-26 01:00");
    expect(text(dayOf(open(["23:00", "01:00"]), [late]))).toEqual([
      "23h à 0h livre",
      "0h à 1h Corujão",
    ]);
  });

  it("não tem linha em dia fechado e sem reserva", () => {
    expect(dayOf([], [])).toEqual([]);
  });
});

describe("splitPast", () => {
  const rows = dayOf(open(["08:00", "12:00"]), [
    booking("Cedo", "2026-12-25 08:00", "2026-12-25 09:00"),
    booking("Agora", "2026-12-25 10:00", "2026-12-25 11:30"),
  ]);
  const split = (local: string) => {
    const { past, rows: left } = splitPast(rows, at(local));
    return { past: past.map(({ name }) => name), rows: text(left) };
  };

  it("guarda só as reservas do que passou e mantém o jogo em andamento", () => {
    expect(split("2026-12-25 10:30")).toEqual({
      past: ["Cedo"],
      rows: ["10h às 11h30 Agora", "11h30 às 12h livre"],
    });
  });

  it("no fim exato, a reserva já passou", () => {
    expect(split("2026-12-25 09:00").past).toEqual(["Cedo"]);
    expect(split("2026-12-25 08:30").past).toEqual([]);
  });

  it("depois de fechar, sobra só o que aconteceu", () => {
    expect(split("2026-12-25 12:00")).toEqual({ past: ["Cedo", "Agora"], rows: [] });
  });
});

describe("agendaSpans", () => {
  const spans = (openingHours: OpeningHours[], bookings: Booking[], local = "2026-12-25 00:00") =>
    agendaSpans(dayOf(openingHours, bookings), at(local)).map(
      (span) => `${formatTimeRange(span)} ${span.kind}`,
    );

  it("junta o que é igual e seguido, e separa o pedido", () => {
    expect(
      spans(open(["08:00", "14:00"]), [
        booking("A", "2026-12-25 10:00", "2026-12-25 11:00"),
        booking("B", "2026-12-25 11:00", "2026-12-25 12:00", "concluida"),
        booking("C", "2026-12-25 12:00", "2026-12-25 13:00", "solicitada"),
      ]),
    ).toEqual(["8h às 10h livre", "10h às 12h ocupado", "12h às 13h pedido", "13h às 14h livre"]);
  });

  it("risca o livre que já começou", () => {
    expect(spans(open(["08:00", "12:00"]), [], "2026-12-25 09:30")).toEqual([
      "8h às 10h ocupado",
      "10h às 12h livre",
    ]);
  });

  it("deixa a pausa entre dois trechos livres", () => {
    expect(spans(open(["08:00", "10:00"], ["14:00", "16:00"]), [])).toEqual([
      "8h às 10h livre",
      "10h às 14h fechado",
      "14h às 16h livre",
    ]);
  });
});
