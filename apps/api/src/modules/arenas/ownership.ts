import type { Db } from "@racha/db";
import { arenas, courts } from "@racha/db/arenas";
import { and, eq, isNull } from "drizzle-orm";

export async function isArenaOwner(
  db: Db,
  arenaId: string,
  accountId: string,
): Promise<boolean> {
  const row = await db
    .select({ id: arenas.id })
    .from(arenas)
    .where(and(eq(arenas.id, arenaId), eq(arenas.ownerId, accountId)))
    .get();
  return row !== undefined;
}

/** Quadra apagada não existe mais para as rotas: `undefined`, que vira 404. */
export async function courtArenaId(db: Db, courtId: string): Promise<string | undefined> {
  const row = await db
    .select({ arenaId: courts.arenaId })
    .from(courts)
    .where(and(eq(courts.id, courtId), isNull(courts.archivedAt)))
    .get();
  return row?.arenaId;
}
