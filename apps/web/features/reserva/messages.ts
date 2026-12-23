import type { BookingByLink } from "@racha/contracts";
import { formatCents, formatDate, formatTime, formatTimeRange, utcToLocal, whatsAppChatUrl } from "@racha/core";

/*
 * Mensagens prontas para a quadra. Vão na URL do WhatsApp, que é outro site: nunca levam
 * nome, telefone nem o link da reserva. A quadra reconhece quem pediu pelo contato e acha o
 * pedido na agenda pelo horário.
 */

type Booking = Pick<BookingByLink, "arena" | "courtName" | "startsAt" | "endsAt" | "priceCents">;

const slot = (booking: Booking) =>
  `*${booking.courtName}*, ${formatDate(utcToLocal(booking.startsAt).date)}, ${formatTimeRange(booking)}`;

const open = ({ arena }: Booking, lines: string[]) =>
  whatsAppChatUrl(arena.whatsapp, lines.join("\n"));

/** É por esta mensagem que o dono fica sabendo do pedido. */
export function requestMessage(booking: Booking & Pick<BookingByLink, "expiresAt">): string {
  const { expiresAt, priceCents } = booking;
  const until = expiresAt === null ? null : utcToLocal(expiresAt);
  return open(booking, [
    "Oi! Pedi este horário pela página de vocês:",
    "",
    slot(booking),
    formatCents(priceCents),
    "",
    until
      ? `Pode confirmar até ${formatTime(until.time)} de ${formatDate(until.date)}? Depois disso o pedido vence.`
      : "Pode confirmar?",
    `Para confirmar: ${window.location.origin}/painel`,
  ]);
}

export const questionMessage = (booking: Booking): string =>
  open(booking, ["Oi! É sobre a minha reserva:", "", slot(booking)]);

/** Pagou, e a reserva não vale mais. */
export const refundMessage = (booking: Booking, reason: string, request: string): string =>
  open(booking, [
    `Oi! Fiz o Pix de ${formatCents(booking.priceCents)} deste horário, mas ${reason}:`,
    "",
    slot(booking),
    "",
    request,
  ]);
