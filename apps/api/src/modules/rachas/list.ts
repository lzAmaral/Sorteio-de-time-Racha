import type { Racha, rachaPatch } from "@racha/contracts";
import { occupiesCourt } from "@racha/core";
import { newId } from "@racha/db";
import type { Db } from "@racha/db";
import { attendances, rachas } from "@racha/db/rachas";
import { and, eq, ne, sql } from "drizzle-orm";
import type * as z from "zod";
import { ApiError } from "../../errors";
import { findBookingPlace } from "../arenas";
import type { BookedGame } from "../bookings";
import { listAttendances } from "./attendance";
import type { Attendance } from "./attendance";

type List = typeof rachas.$inferSelect;

/** A lista do link do grupo, ou 404. */
export async function findList(db: Db, token: string): Promise<List> {
  const list = await db.select().from(rachas).where(eq(rachas.token, token)).get();
  if (!list) throw new ApiError("not_found");
  return list;
}

/** Link da lista de uma reserva, ou nulo se ela ainda não foi criada. */
export async function findListToken(db: Db, bookingId: string): Promise<string | null> {
  return (await byBooking(db, bookingId).get())?.token ?? null;
}

/**
 * A lista da reserva, criada agora se ainda não existir. A que já existe volta como está,
 * mesmo com outro limite no pedido e mesmo que a reserva tenha caído depois.
 */
export async function ensureList(
  db: Db,
  game: BookedGame,
  maxPlayers: number,
  now: number,
): Promise<List> {
  const existing = await byBooking(db, game.id).get();
  if (existing) return existing;

  if (game.status === "solicitada") {
    // A lista não tem como dizer ao grupo que o jogo ainda depende da resposta da quadra.
    throw new ApiError(
      "invalid_transition",
      "A quadra ainda não confirmou essa reserva. Crie a lista depois da confirmação.",
    );
  }
  requireOpen(game, now);
  // No toque duplo, a reserva única na tabela escolhe a primeira, e as duas a recebem.
  const [, [list]] = await db.batch([
    db
      .insert(rachas)
      .values({ id: newId(), token: newId(), bookingId: game.id, maxPlayers, createdAt: now })
      .onConflictDoNothing(),
    byBooking(db, game.id),
  ]);
  return list!;
}

/**
 * O que quem reservou muda na lista, em uma transação. ID que não é desta lista não apaga nada
 * nem dá erro: repetir funciona, e ninguém descobre o que existe em outra.
 */
export async function changeList(
  db: Db,
  game: BookedGame,
  { maxPlayers, removeIds = [] }: z.output<typeof rachaPatch>,
  now: number,
): Promise<{ list: List; answers: Attendance[] }> {
  const existing = await byBooking(db, game.id).get();
  if (!existing) throw new ApiError("not_found");
  requireOpen(game, now);
  const [, , [list], answers] = await db.batch([
    db
      .update(rachas)
      .set({ maxPlayers, updatedAt: now })
      // Sem limite no pedido, ou com o que já vale, não grava.
      .where(
        and(
          eq(rachas.id, existing.id),
          ne(rachas.maxPlayers, maxPlayers ?? rachas.maxPlayers),
        ),
      ),
    db.delete(attendances).where(
      and(
        eq(attendances.rachaId, existing.id),
        // Em JSON porque o D1 aceita até 100 parâmetros por consulta.
        sql`${attendances.id} in (select value from json_each(${JSON.stringify(removeIds)}))`,
      ),
    ),
    byBooking(db, game.id),
    listAttendances(db, existing.id),
  ]);
  return { list: list!, answers };
}

/** Só há o que combinar enquanto a reserva vale e o jogo não acabou. */
export function requireOpen(game: BookedGame, now: number): void {
  if (!occupiesCourt(game.status)) {
    throw new ApiError("invalid_transition", "A reserva desse jogo não vale mais.");
  }
  if (game.endsAt <= now) throw new ApiError("invalid_transition", "Esse jogo já acabou.");
}

/**
 * O que o link do grupo mostra. Campo a campo: o token da reserva, que permite cancelar e
 * ver o Pix, nunca chega aqui.
 */
export async function showList(
  db: Db,
  { token, maxPlayers }: List,
  { arenaId, courtId, status, startsAt, endsAt }: BookedGame,
  answers: readonly Attendance[],
): Promise<Racha> {
  const place = await findBookingPlace(db, arenaId, courtId);
  if (!place) throw new ApiError("not_found");
  const going = answers
    .filter((answer) => answer.going)
    .map(({ id, name, goalkeeper }) => ({ id, name, goalkeeper }));
  return {
    token,
    arena: { slug: place.slug, name: place.name },
    courtName: place.courtName,
    startsAt,
    endsAt,
    cancelled: !occupiesCourt(status),
    maxPlayers,
    // A reserva não é gravada: quando alguém desiste, o primeiro dela já aparece dentro.
    confirmed: going.slice(0, maxPlayers),
    waitlist: going.slice(maxPlayers),
    declinedCount: answers.length - going.length,
  };
}

const byBooking = (db: Db, bookingId: string) =>
  db.select().from(rachas).where(eq(rachas.bookingId, bookingId));
