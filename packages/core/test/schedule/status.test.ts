import { describe, expect, it } from "vitest";
import {
  BOOKING_STATUSES,
  canTransitionBooking,
  isRequestExpired,
  occupiesCourt,
  transitionBooking,
} from "../../src/schedule";
import { expectCode } from "./helpers";

describe("estados da reserva", () => {
  it("aceita só as transições previstas, entre todos os pares", () => {
    const allowed = BOOKING_STATUSES.flatMap((from) =>
      BOOKING_STATUSES.filter((to) => canTransitionBooking(from, to).ok).map(
        (to) => `${from} → ${to}`,
      ),
    );
    expect(allowed).toEqual([
      "solicitada → confirmada",
      "solicitada → recusada",
      "solicitada → cancelada",
      "solicitada → expirada",
      "confirmada → concluida",
      "confirmada → cancelada",
    ]);
  });

  it("transitionBooking devolve o novo estado ou lança com código", () => {
    expect(transitionBooking("solicitada", "confirmada")).toBe("confirmada");
    expectCode(() => transitionBooking("expirada", "confirmada"), "transicao-invalida");
    expectCode(() => transitionBooking("confirmada", "confirmada"), "transicao-invalida");
    expect(canTransitionBooking("cancelada", "concluida")).toMatchObject({
      ok: false,
      code: "transicao-invalida",
    });
  });

  it("recusada, cancelada e expirada liberam a quadra", () => {
    expect(BOOKING_STATUSES.filter(occupiesCourt)).toEqual([
      "solicitada",
      "confirmada",
      "concluida",
    ]);
  });
});

describe("isRequestExpired", () => {
  const expiresAt = 1_000_000;

  it("vence no próprio instante do prazo", () => {
    const booking = { status: "solicitada" as const, expiresAt };
    expect(isRequestExpired(booking, expiresAt - 1)).toBe(false);
    expect(isRequestExpired(booking, expiresAt)).toBe(true);
  });

  it("só solicitada com prazo vence", () => {
    expect(isRequestExpired({ status: "confirmada", expiresAt }, expiresAt + 1)).toBe(false);
    expect(isRequestExpired({ status: "solicitada", expiresAt: null }, expiresAt)).toBe(false);
  });
});
