import type { Db } from "@racha/db";
import { newId } from "@racha/db";
import { arenas, courts, user } from "@racha/db/schema";

/** Uma conta com uma arena e duas quadras (courts), prontas para receber reservas. */
export async function seedArena(db: Db) {
  const [ownerId, arenaId] = [newId(), newId()];
  const owner = { id: ownerId, name: "Dono de teste", email: `${ownerId}@example.com` };
  const courtIds = [newId(), newId()] as const;
  await db.batch([
    db.insert(user).values(owner),
    db.insert(arenas).values({
      id: arenaId,
      ownerId,
      requestId: crypto.randomUUID(),
      slug: `arena-${arenaId}`,
      name: "Arena Teste",
      whatsapp: "+5511987654321",
      city: "São Paulo",
      minLeadMinutes: 0,
      holdMinutes: 60,
    }),
    db.insert(courts).values(
      courtIds.map((id, i) => ({
        id,
        arenaId,
        requestId: crypto.randomUUID(),
        name: `Quadra ${i + 1}`,
      })),
    ),
  ]);
  return { owner, arenaId, courtId: courtIds[0], otherCourtId: courtIds[1] };
}

export type Seed = Awaited<ReturnType<typeof seedArena>>;
