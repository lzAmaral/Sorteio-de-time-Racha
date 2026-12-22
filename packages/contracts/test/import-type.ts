/**
 * Confere, no typecheck, que a página pública consegue trabalhar só com `import type`: os
 * tipos de entrada e saída saem completos, sem `any` e sem trazer o Zod para o navegador.
 */
import type {
  Availability,
  BookingByLink,
  ErrorCode,
  ErrorResponse,
  PublicArena,
  PublicBookingInput,
} from "../src";

type IsAny<T> = 0 extends 1 & T ? true : false;
type NotAny<T> = IsAny<T> extends true ? never : T;

export const input: NotAny<PublicBookingInput> = {
  requestId: "7f3c1f0e-2a4b-4c5d-8e6f-0123456789ab",
  courtId: "0123456789abcdefghijklmno",
  startsAt: Date.UTC(2027, 0, 6, 22),
  durationMinutes: 60,
  customerName: "Zé",
  customerPhone: "(11) 98765-4321",
};

// @ts-expect-error duração que a página não oferece
export const badDuration: PublicBookingInput["durationMinutes"] = 45;

export const priceOf = (availability: NotAny<Availability>): number | undefined =>
  availability.courts[0]?.starts[0]?.priceCents;

export const isWaiting = (booking: NotAny<BookingByLink>): boolean =>
  booking.status === "solicitada" && booking.expiresAt !== null;

// @ts-expect-error telefone de quem reservou não existe na página pública
export const leaked = (booking: BookingByLink) => booking.customerPhone;

export const courtNames = (arena: NotAny<PublicArena>): string[] =>
  arena.courts.map(({ name }) => name);

export const isTaken = (response: NotAny<ErrorResponse>): boolean =>
  response.error.code === ("slot_taken" satisfies ErrorCode);
