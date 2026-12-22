import type { Db } from "@racha/db";
import { purchases } from "@racha/db/billing";
import { eq } from "drizzle-orm";

export async function purchaseArenaId(db: Db, id: string): Promise<string | undefined> {
  const row = await db
    .select({ arenaId: purchases.arenaId })
    .from(purchases)
    .where(eq(purchases.id, id))
    .get();
  return row?.arenaId;
}
