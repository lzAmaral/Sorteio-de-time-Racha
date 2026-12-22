import type { Db } from "@racha/db";
import { arenas, courts } from "@racha/db/arenas";
import { and, eq } from "drizzle-orm";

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

export async function courtArenaId(db: Db, courtId: string): Promise<string | undefined> {
  const row = await db
    .select({ arenaId: courts.arenaId })
    .from(courts)
    .where(eq(courts.id, courtId))
    .get();
  return row?.arenaId;
}
