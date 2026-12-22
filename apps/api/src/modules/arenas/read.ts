import type { Arena, ArenaSummary, Court } from "@racha/contracts";
import type { Db } from "@racha/db";
import { arenas, courts, openingHours, priceRules } from "@racha/db/arenas";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { ApiError } from "../../errors";
import { arenaPaidUntil } from "../billing";

export type PublishedArena = Pick<
  Arena,
  | "id"
  | "slug"
  | "name"
  | "city"
  | "address"
  | "cancellationPolicy"
  | "minLeadMinutes"
  | "holdMinutes"
  /** Com funcionamento e preços no formato de `canBook` e `bookingPriceCents`. */
  | "courts"
> & {
  /** Falso com a mensalidade vencida: responda `bookings_paused` a quem tentar reservar. */
  acceptingBookings: boolean;
};

/**
 * Arena publicada, para a página pública e o pedido de reserva. Não traz telefone nem chave
 * Pix: quem já tem uma reserva recebe os dois por `findBookingPlace`.
 */
export async function findPublishedArena(
  db: Db,
  slug: string,
  now: number,
): Promise<PublishedArena | undefined> {
  const found = await findArena(db, and(eq(arenas.slug, slug), isNotNull(arenas.publishedAt)));
  if (!found) return undefined;
  const { row, courts } = found;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    city: row.city,
    address: row.address,
    cancellationPolicy: row.cancellationPolicy,
    minLeadMinutes: row.minLeadMinutes,
    holdMinutes: row.holdMinutes,
    acceptingBookings: isPaid(await arenaPaidUntil(db, row.id), now),
    courts,
  };
}

/** Quadra em uso, se for desta arena. Confira com ela todo `courtId` que vem de fora. */
export async function findCourt(
  db: Db,
  arenaId: string,
  courtId: string,
): Promise<Court | undefined> {
  const where = and(eq(courts.arenaId, arenaId), eq(courts.id, courtId));
  const [court] = assemble(...(await db.batch(courtQueries(db, where))));
  return court;
}

export type BookingPlace = Pick<
  Arena,
  "slug" | "name" | "city" | "address" | "whatsapp" | "cancellationPolicy" | "pix"
> & { courtName: string };

/**
 * Onde é a reserva e como falar e pagar, para quem tem o link dela. Vale também para quadra
 * já apagada, porque a reserva antiga continua abrindo.
 */
export async function findBookingPlace(
  db: Db,
  arenaId: string,
  courtId: string,
): Promise<BookingPlace | undefined> {
  const found = await db
    .select({ arena: arenas, courtName: courts.name })
    .from(courts)
    .innerJoin(arenas, eq(arenas.id, courts.arenaId))
    .where(and(eq(courts.arenaId, arenaId), eq(courts.id, courtId)))
    .get();
  if (!found) return undefined;
  const { slug, name, city, address, whatsapp, cancellationPolicy } = found.arena;
  return {
    slug,
    name,
    city,
    address,
    whatsapp,
    cancellationPolicy,
    pix: pixOf(found.arena),
    courtName: found.courtName,
  };
}

/** As arenas da conta. */
export async function listArenas(db: Db, ownerId: string): Promise<ArenaSummary[]> {
  const { id, slug, name, publishedAt } = arenas;
  const rows = await db
    .select({ id, slug, name, publishedAt })
    .from(arenas)
    .where(eq(arenas.ownerId, ownerId))
    .orderBy(arenas.createdAt, arenas.id);
  return Promise.all(
    rows.map(async (row) => ({ ...row, paidUntil: await arenaPaidUntil(db, row.id) })),
  );
}

/** A arena como o dono vê. */
export async function readArena(db: Db, arenaId: string): Promise<Arena> {
  const [found, paidUntil] = await Promise.all([
    findArena(db, eq(arenas.id, arenaId)),
    arenaPaidUntil(db, arenaId),
  ]);
  if (!found) throw new ApiError("not_found");
  const { row } = found;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    publishedAt: row.publishedAt,
    paidUntil,
    whatsapp: row.whatsapp,
    city: row.city,
    address: row.address,
    pix: pixOf(row),
    cancellationPolicy: row.cancellationPolicy,
    minLeadMinutes: row.minLeadMinutes,
    holdMinutes: row.holdMinutes,
    courts: found.courts,
  };
}

/** A mensalidade está em dia enquanto o fim do período pago não chegar. */
export const isPaid = (paidUntil: number | null, now: number) =>
  paidUntil !== null && paidUntil > now;

type ArenaRow = typeof arenas.$inferSelect;

const pixOf = ({ pixKey, pixKeyType, pixReceiverName }: ArenaRow): Arena["pix"] =>
  pixKey && pixKeyType && pixReceiverName
    ? { key: pixKey, keyType: pixKeyType, receiverName: pixReceiverName }
    : null;

/** Uma ida ao banco só, com a arena e tudo o que é dela. */
async function findArena(db: Db, where: SQL | undefined) {
  const [[row], ...rules] = await db.batch([
    db.select().from(arenas).where(where),
    ...courtQueries(db, where),
  ]);
  return row && { row, courts: assemble(...rules) };
}

/** Quadras em uso e suas faixas. `where` pode filtrar por coluna da arena ou da quadra. */
function courtQueries(db: Db, where: SQL | undefined) {
  const inUse = and(where, isNull(courts.archivedAt));
  return [
    db
      .select({ id: courts.id, arenaId: courts.arenaId, name: courts.name })
      .from(courts)
      .innerJoin(arenas, eq(arenas.id, courts.arenaId))
      .where(inUse)
      .orderBy(courts.createdAt, courts.id),
    db
      .select({ range: openingHours })
      .from(openingHours)
      .innerJoin(courts, eq(courts.id, openingHours.courtId))
      .innerJoin(arenas, eq(arenas.id, courts.arenaId))
      .where(inUse)
      .orderBy(openingHours.weekday, openingHours.start),
    db
      .select({ range: priceRules })
      .from(priceRules)
      .innerJoin(courts, eq(courts.id, priceRules.courtId))
      .innerJoin(arenas, eq(arenas.id, courts.arenaId))
      .where(inUse)
      .orderBy(priceRules.weekday, priceRules.start),
  ] as const;
}

function assemble(
  rows: Pick<Court, "id" | "arenaId" | "name">[],
  hours: { range: typeof openingHours.$inferSelect }[],
  prices: { range: typeof priceRules.$inferSelect }[],
): Court[] {
  return rows.map((court) => ({
    ...court,
    openingHours: rangesOf(court.id, hours),
    priceRules: rangesOf(court.id, prices),
  }));
}

function rangesOf<R extends { courtId: string }>(courtId: string, rows: { range: R }[]) {
  return rows
    .filter(({ range }) => range.courtId === courtId)
    .map(({ range: { courtId: _, ...range } }) => range);
}
