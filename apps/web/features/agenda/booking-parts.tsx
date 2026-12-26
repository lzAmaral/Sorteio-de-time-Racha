import type { Arena, Booking } from "@racha/contracts";
import { formatCents } from "@racha/core";
import { Badge } from "@/components/ui/badge";
import { courtName, longDay, timeLeft, whenOf } from "./model";

/*
 * O que a folha da reserva e a demonstração da oferta mostram igual. Nada aqui fala com a API.
 */

/** A situação e, no pedido, quanto falta para vencer. */
export function StatusBadge({ booking: { status, expiresAt }, now }: { booking: Booking; now: number }) {
  switch (status) {
    case "solicitada":
      return (
        <Badge variant="pending">
          <span>
            Esperando você
            {expiresAt !== null && (
              <>
                {" "}
                · <span className="sr-only">vence em </span>
                {timeLeft(expiresAt, now)}
              </>
            )}
          </span>
        </Badge>
      );
    case "confirmada":
      return <Badge variant="success">Confirmada</Badge>;
    case "concluida":
      return <Badge variant="neutral">Concluída</Badge>;
    case "recusada":
      return <Badge variant="destructive">Recusada</Badge>;
    case "cancelada":
      return <Badge variant="destructive">Cancelada</Badge>;
    case "expirada":
      return <Badge variant="destructive">Expirada</Badge>;
  }
}

/** "Hoje, sex., 25/12 · Society 1 · R$ 140,00 · horário fixo". */
export function BookingFacts({ arena, booking, today }: { arena: Arena; booking: Booking; today: string }) {
  const { date, note } = whenOf(arena, booking, today);
  const facts = [
    longDay(date, today) + (note ? ` (${note})` : ""),
    courtName(arena, booking.courtId),
    formatCents(booking.priceCents),
    booking.origin === "fixo" && "horário fixo",
  ].filter(Boolean);
  // O espaço antes do ponto não quebra: a linha nunca começa por ele.
  return <p className="wrap-anywhere">{facts.join("\u00a0· ")}</p>;
}

/** Fica junto do botão: é na hora de confirmar que o golpe acontece. */
export const PixWarning = () => (
  <p className="rounded-lg bg-muted p-4">
    <strong>Confira no extrato do banco, não no comprovante.</strong> Comprovante falso é golpe comum.
  </p>
);
