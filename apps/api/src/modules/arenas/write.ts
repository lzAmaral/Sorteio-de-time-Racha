import { MAX_ARENAS, MAX_COURTS } from "@racha/contracts";
import type { arenaInput, arenaPatch, Arena, courtInput, courtPatch } from "@racha/contracts";
import { unpricedOpeningHours } from "@racha/core";
import { newId, selectRows } from "@racha/db";
import type { Db } from "@racha/db";
import { arenas, courts, openingHours, priceRules } from "@racha/db/arenas";
import { and, eq, isNull, ne, notExists, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type * as z from "zod";
import { ApiError } from "../../errors";
import { busyIntervals } from "../bookings";
import { recordEvent } from "../events";
import { isPaid, readArena } from "./read";
import { isReservedSlug, slugCandidates } from "./slug";

/** Cria a arena e devolve o ID. A mesma `requestId` devolve a que já existe, como está hoje. */
export async function createArena(
  db: Db,
  ownerId: string,
  { pix, ...data }: z.output<typeof arenaInput>,
  now: number,
): Promise<string> {
  const ofOwner = eq(arenas.ownerId, ownerId);
  for (const slug of slugCandidates(data.name)) {
    const arena = { ...data, ...pixColumns(pix), id: newId(), ownerId, slug };
    const [, owned] = await db.batch([
      // Não grava se o endereço ou a `requestId` já existirem, ou se a conta está no limite.
      // As arenas da conta, lidas em seguida, dizem qual foi.
      db
        .insert(arenas)
        .select(
          selectRows(
            arenas,
            [{ ...arena, publishedAt: null, createdAt: now, updatedAt: now }],
            sql`(select count(*) from ${arenas} where ${ofOwner}) < ${MAX_ARENAS}`,
          ),
        )
        .onConflictDoNothing(),
      db.select({ id: arenas.id, requestId: arenas.requestId }).from(arenas).where(ofOwner),
    ]);
    const saved = owned.find(({ requestId }) => requestId === data.requestId);
    if (!saved && owned.length >= MAX_ARENAS) {
      throw new ApiError("limit_reached", `Cada conta pode ter até ${MAX_ARENAS} páginas de quadra.`);
    }
    if (!saved) continue;
    // Pedido repetido encontra a arena de antes, com outro ID, e não conta de novo.
    if (saved.id === arena.id) {
      await recordEvent(db, { name: "quadra_criada", arenaId: arena.id }, now);
    }
    return saved.id;
  }
  throw new Error("Nenhum endereço livre para a arena");
}

export async function updateArena(
  db: Db,
  arenaId: string,
  { pix, ...patch }: z.output<typeof arenaPatch>,
  now: number,
): Promise<void> {
  if (patch.slug && isReservedSlug(patch.slug)) throw new ApiError("slug_taken");
  const other = alias(arenas, "other");
  const slugIsFree =
    patch.slug &&
    notExists(
      db
        .select({ id: other.id })
        .from(other)
        .where(and(eq(other.slug, patch.slug), ne(other.id, arenaId))),
    );
  const updated = await db
    .update(arenas)
    .set({ ...patch, ...(pix !== undefined && pixColumns(pix)), updatedAt: now })
    .where(and(eq(arenas.id, arenaId), slugIsFree || undefined))
    .returning({ id: arenas.id });
  // A arena existe, porque o dono já foi conferido: só o endereço pode ter impedido.
  if (updated.length === 0) throw new ApiError("slug_taken");
}

/** Põe a página no ar. Se já está, não confere nada nem muda a data. */
export async function publishArena(db: Db, arenaId: string, now: number): Promise<void> {
  const arena = await readArena(db, arenaId);
  if (arena.publishedAt !== null) return;
  // Nesta ordem, para ninguém pagar e só depois descobrir que falta cadastro.
  const missing = missingToPublish(arena);
  if (missing.length > 0) {
    throw new ApiError("arena_incomplete", `Para publicar, falta: ${missing.join("; ")}.`);
  }
  if (!isPaid(arena.paidUntil, now)) throw new ApiError("subscription_required");
  const published = await db
    .update(arenas)
    .set({ publishedAt: now, updatedAt: now })
    .where(and(eq(arenas.id, arenaId), isNull(arenas.publishedAt)))
    .returning({ id: arenas.id });
  if (published.length > 0) {
    await recordEvent(db, { name: "pagina_publicada", arenaId }, now);
  }
}

function missingToPublish({ pix, courts }: Arena): string[] {
  const missing = courts.flatMap(({ name, openingHours, priceRules }) => {
    if (openingHours.length === 0) return [`horário de funcionamento de ${name}`];
    const unpriced = unpricedOpeningHours(openingHours, priceRules);
    return unpriced.length > 0 ? [`preço em parte do horário de ${name}`] : [];
  });
  if (courts.length === 0) missing.push("uma quadra");
  if (!pix) missing.push("a chave Pix que recebe o aluguel");
  return missing;
}

/** Cria a quadra e devolve o ID. A mesma `requestId` devolve a que já existe. */
export async function createCourt(
  db: Db,
  arenaId: string,
  { requestId, name, ...ranges }: z.output<typeof courtInput>,
  now: number,
): Promise<string> {
  const court = {
    id: newId(),
    arenaId,
    requestId,
    name,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  const sameRequest = and(eq(courts.arenaId, arenaId), eq(courts.requestId, requestId));
  const inUse = and(eq(courts.arenaId, arenaId), isNull(courts.archivedAt));
  // O limite é conferido na própria gravação: o D1 executa uma transação por vez, então dois
  // pedidos simultâneos não passam juntos pela última vaga.
  const [[saved]] = await db.batch([
    db
      .insert(courts)
      .select(
        selectRows(
          courts,
          [court],
          sql`(select count(*) from ${courts} where ${inUse}) < ${MAX_COURTS}
            and not exists (select 1 from ${courts} where ${sameRequest})`,
        ),
      )
      .returning({ id: courts.id }),
    ...replaceRanges(db, court.id, ranges),
  ]);
  if (saved) return saved.id;

  const previous = await db.select({ id: courts.id }).from(courts).where(sameRequest).get();
  if (previous) return previous.id;
  throw new ApiError("limit_reached", `Cada arena pode ter até ${MAX_COURTS} quadras.`);
}

export async function updateCourt(
  db: Db,
  courtId: string,
  { name, ...ranges }: z.output<typeof courtPatch>,
  now: number,
): Promise<void> {
  await db.batch([
    db.update(courts).set({ name, updatedAt: now }).where(eq(courts.id, courtId)),
    ...replaceRanges(db, courtId, ranges),
  ]);
}

/** Tira a quadra de uso. A linha fica, por causa das reservas antigas. */
export async function archiveCourt(db: Db, courtId: string, now: number): Promise<void> {
  const future = { startsAt: now, endsAt: Number.MAX_SAFE_INTEGER };
  if ((await busyIntervals(db, [courtId], future, now)).length > 0) {
    throw new ApiError("court_in_use");
  }
  await db
    .update(courts)
    .set({ archivedAt: now, updatedAt: now })
    .where(eq(courts.id, courtId));
}

/**
 * Troca por inteiro o funcionamento e a tabela de preços que vierem. Use dentro de um
 * `batch`, que é uma transação. Quadra que não chegou a ser criada não recebe nada.
 */
function replaceRanges(
  db: Db,
  courtId: string,
  ranges: Pick<z.output<typeof courtPatch>, "openingHours" | "priceRules">,
) {
  const exists = sql`exists (select 1 from ${courts} where ${courts.id} = ${courtId})`;
  const ofCourt = <R extends object>(rows: R[]) => rows.map((row) => ({ courtId, ...row }));
  return [
    ...(ranges.openingHours
      ? [
          db.delete(openingHours).where(eq(openingHours.courtId, courtId)),
          db
            .insert(openingHours)
            .select(selectRows(openingHours, ofCourt(ranges.openingHours), exists)),
        ]
      : []),
    ...(ranges.priceRules
      ? [
          db.delete(priceRules).where(eq(priceRules.courtId, courtId)),
          db.insert(priceRules).select(selectRows(priceRules, ofCourt(ranges.priceRules), exists)),
        ]
      : []),
  ];
}

const pixColumns = (pix: Arena["pix"]) => ({
  pixKey: pix?.key ?? null,
  pixKeyType: pix?.keyType ?? null,
  pixReceiverName: pix?.receiverName ?? null,
});
