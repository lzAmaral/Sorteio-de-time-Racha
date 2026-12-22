import type { Db } from "@racha/db";
import { entitlements } from "@racha/db/billing";
import { eq, max } from "drizzle-orm";

/**
 * Fim do último período pago da quadra, ou `null` se nunca houve um. A mensalidade está
 * em dia enquanto for maior que agora. Usada para publicar e para aceitar pedidos.
 */
export async function arenaPaidUntil(db: Db, arenaId: string): Promise<number | null> {
  const row = await db
    .select({ paidUntil: max(entitlements.endsAt) })
    .from(entitlements)
    .where(eq(entitlements.arenaId, arenaId))
    .get();
  return row?.paidUntil ?? null;
}
