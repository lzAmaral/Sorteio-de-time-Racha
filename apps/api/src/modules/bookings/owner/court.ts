import type { Court } from "@racha/contracts";
import { bookingPriceCents, ScheduleError } from "@racha/core";
import type { Db } from "@racha/db";
import { ApiError } from "../../../errors";
import { findCourt } from "../../arenas";

/** A quadra do corpo do pedido, se for da arena da URL. A de outra arena dá o mesmo 404. */
export async function ownCourt(db: Db, arenaId: string, courtId: string): Promise<Court> {
  const court = await findCourt(db, arenaId, courtId);
  if (!court) throw new ApiError("not_found", "Quadra não encontrada.");
  return court;
}

/**
 * Preço pela tabela da quadra. Sem preço no horário, a tela pede o valor ao dono e envia de
 * novo com `priceCents`: nas rotas dele, `slot_unavailable` só tem este motivo.
 */
export function tablePrice(
  { priceRules }: Court,
  startsAt: number,
  durationMinutes: number,
): number {
  try {
    return bookingPriceCents({ priceRules, startsAt, durationMinutes });
  } catch (error) {
    if (error instanceof ScheduleError && error.code === "faixa-sem-preco") {
      throw new ApiError(
        "slot_unavailable",
        "Esse horário não tem preço na tabela. Informe o valor da reserva.",
      );
    }
    throw error;
  }
}
