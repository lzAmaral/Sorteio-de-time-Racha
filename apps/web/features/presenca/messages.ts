import type { BookingByLink } from "@racha/contracts";
import { formatDate, formatTimeRange, utcToLocal, whatsAppShareUrl } from "@racha/core";

/** Endereço da lista, no site em que a pessoa está. É o que pode ir para o grupo. */
export const listUrl = (rachaToken: string) => `${window.location.origin}/r/${rachaToken}`;

/**
 * O convite para o grupo, já no WhatsApp. O link da reserva permite cancelar e nunca entra
 * aqui: só o da lista.
 */
export function inviteUrl(
  { arena, courtName, startsAt, endsAt }: BookingByLink,
  rachaToken: string,
): string {
  const when = `${formatDate(utcToLocal(startsAt).date)}, ${formatTimeRange({ startsAt, endsAt })}`;
  return whatsAppShareUrl(
    [
      `*Vai ter racha: ${when}*`,
      `${courtName}, ${arena.name}`,
      "",
      "Diga se você vai:",
      listUrl(rachaToken),
    ].join("\n"),
  );
}
