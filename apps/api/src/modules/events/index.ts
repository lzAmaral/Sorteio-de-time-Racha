import { sendEvent } from "@racha/contracts";
import type { SERVER_EVENTS, VISIT_ORIGINS } from "@racha/contracts";
import { newId } from "@racha/db";
import type { Db } from "@racha/db";
import { usageEvents } from "@racha/db/events";
import { logFailure } from "../../errors";
import { route } from "../../route";

/** Só estes campos: nome, telefone e chave Pix não têm onde entrar. */
export interface ServerEvent {
  name: (typeof SERVER_EVENTS)[number];
  arenaId: string;
  /** De onde veio a visita, quando a operação souber. */
  origin?: (typeof VISIT_ORIGINS)[number];
}

/**
 * Registra um evento do funil. Nunca lança: se o banco falhar, a métrica se perde e a
 * falha vai para o log.
 *
 * Chame com `await`, depois que a operação principal já gravou, e nunca dentro do `batch`
 * dela: sem `await`, o Worker pode encerrar antes de gravar; no `batch`, a métrica
 * derrubaria a operação.
 *
 * **Para não contar duas vezes**, registre só quando esta chamada mudou alguma coisa. Cada
 * chamada grava uma linha nova; a função não tem como reconhecer uma repetição.
 *
 * - Criação com `requestId`: só se `replayed` for `false`.
 * - Mudança de estado (publicar, confirmar): só se o `update` alterou a linha agora, e não
 *   se ela já estava nesse estado.
 * - Webhook: só na entrega que liberou o período, não nas repetidas.
 *
 * ```ts
 * const result = await occupySlots(db, booking, now);
 * if (!result.ok) throw new ApiError(result.code);
 * if (!result.replayed) await recordEvent(db, { name: "reserva_pedida", arenaId }, now);
 * ```
 *
 * O que cada nome conta:
 *
 * - `quadra_criada`: cadastro novo (`POST /api/arenas`), não cada quadra dentro dele.
 * - `pix_gerado` e `mensalidade_paga`: a mensalidade, nunca o Pix do aluguel.
 * - `pagina_publicada`: a página entrou no ar.
 * - `reserva_pedida` e `reserva_confirmada`: pedido feito pela página. Reserva que o dono
 *   lança à mão não entra.
 */
export async function recordEvent(
  db: Db,
  { name, arenaId, origin }: ServerEvent,
  now: number,
): Promise<void> {
  try {
    await db.insert(usageEvents).values({ id: newId(), name, arenaId, origin, createdAt: now });
  } catch (error) {
    logFailure(error);
  }
}

export const eventsRoutes = [
  route(sendEvent, async ({ body: { requestId, name, origin }, db, now }) => {
    await db
      .insert(usageEvents)
      .values({ id: requestId, name, origin, createdAt: now })
      .onConflictDoNothing();
    return { received: true as const };
  }),
];
