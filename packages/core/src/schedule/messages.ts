import { formatDate, formatTimeRange } from "./labels";
import type { AvailableStart } from "./availability";
import { utcToLocal } from "./time";
import type { Interval } from "./types";

/*
 * Textos que o dono manda pelo WhatsApp. A data vai sempre por extenso: a mensagem pode ser
 * lida no dia seguinte, quando "hoje" já é outro dia.
 */

/** Conversa com um número. Sem número, o WhatsApp pergunta para quem mandar. */
export function whatsAppChatUrl(phone: string | null, text?: string): string {
  const search = text ? `?text=${encodeURIComponent(text)}` : "";
  return `https://wa.me/${(phone ?? "").replace(/\D/g, "")}${search}`;
}

/**
 * Horários livres de um dia, por quadra. `starts` vem de `availableStarts`: inícios seguidos
 * viram um intervalo só, "19h às 22h". Quadra sem horário livre não aparece.
 */
export function freeHoursMessage({
  arenaName,
  date,
  today,
  courts,
  url,
}: {
  arenaName: string;
  /** Dia de funcionamento, "AAAA-MM-DD". */
  date: string;
  today: string;
  courts: readonly { name: string; starts: readonly AvailableStart[] }[];
  /** Página da quadra. */
  url: string;
}): string {
  // "hoje, ter., 22/12", mas só "sáb., 26/12" para os outros dias.
  const day = date === today ? `hoje, ${formatDate(date)}` : formatDate(date);
  const lines = courts
    .map(({ name, starts }) => ({ name, hours: joinStarts(starts).map((range) => formatTimeRange(range)) }))
    .filter(({ hours }) => hours.length > 0)
    .map(({ name, hours }) => (courts.length > 1 ? `${name}: ${hours.join(", ")}` : hours.join("\n")));
  if (lines.length === 0) {
    return `${arenaName}: sem horário livre ${day}.\n\nVeja outros dias:\n${url}`;
  }
  return `*Horários livres ${day}*\n${arenaName}\n\n${lines.join("\n")}\n\nReserve pelo link:\n${url}`;
}

/** Junta inícios que se emendam: de 19h, 19h30 e 20h, com uma hora cada, saem 19h às 21h. */
function joinStarts(starts: readonly Interval[]): Interval[] {
  const joined: Interval[] = [];
  for (const { startsAt, endsAt } of starts) {
    const last = joined.at(-1);
    if (last && startsAt <= last.endsAt) last.endsAt = Math.max(last.endsAt, endsAt);
    else joined.push({ startsAt, endsAt });
  }
  return joined;
}

/** Aviso ao cliente depois que o dono responde. `url` é o link da reserva dele. */
export function bookingMessage({
  status,
  customerName,
  arenaName,
  courtName,
  startsAt,
  endsAt,
  url,
}: Interval & {
  status: "confirmada" | "recusada" | "cancelada";
  customerName: string;
  arenaName: string;
  courtName: string;
  url: string;
}): string {
  const when = `${formatDate(utcToLocal(startsAt).date)}, ${formatTimeRange({ startsAt, endsAt })}`;
  const what = `${when}, ${courtName}, ${arenaName}.`;
  const hello = `Oi, ${firstName(customerName)}.`;
  switch (status) {
    case "confirmada":
      return `${hello} Sua reserva está confirmada:\n${what}\n\nOs detalhes estão aqui:\n${url}`;
    case "recusada":
      return `${hello} Não consegui confirmar o seu pedido:\n${what}\n\nSe você já pagou, me avise para combinarmos a devolução.\n${url}`;
    case "cancelada":
      return `${hello} Sua reserva foi cancelada:\n${what}\n\nSe você já pagou, me avise para combinarmos a devolução.\n${url}`;
  }
}

/** "Maria Fernanda de Albuquerque" → "Maria". */
export const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? "";
