import {
  BLOCK_MINUTES,
  BOOKING_STATUSES,
  bookingBlocks,
  canTransitionBooking,
  isRequestExpired,
  occupiesCourt,
} from "@racha/core";
import type { BookingStatus, Interval } from "@racha/core";
import { newId, selectRows } from "@racha/db";
import type { Db } from "@racha/db";
import { bookings, bookingSlots, recurringBookings } from "@racha/db/bookings";
import { and, eq, gt, inArray, lt, not, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

/*
 * Único lugar que grava em `booking_slots` e que muda o estado de uma reserva que segura
 * horário. Cada função é um `batch`: uma transação no D1, que executa uma por vez.
 *
 * A disputa é resolvida por condição dentro do SQL ("grave se estiver livre"), e não por
 * erro de chave única. Quem perde recebe `slot_taken`, sem exceção e sem nada gravado. A
 * chave única continua como última garantia, caso alguém grave sem passar por aqui.
 */

export type Booking = typeof bookings.$inferSelect;
export type RecurringBooking = typeof recurringBookings.$inferSelect;

/**
 * Situação já com o prazo: o banco só grava `expirada` quando outro pedido precisa do
 * horário, então até lá a linha continua `solicitada`.
 */
export const statusAt = (booking: Booking, now: number): BookingStatus =>
  isRequestExpired(booking, now) ? "expirada" : booking.status;

/**
 * Quantos pedidos da página podem esperar resposta ao mesmo tempo. Só conta o que está no
 * prazo: respondido, cancelado ou vencido abre vaga. O motivo de cada número está em
 * docs/operacao.md.
 */
export const MAX_PENDING = { phoneInArena: 4, phone: 6, arena: 40 } as const;

/**
 * Quantos se pode criar em 24 horas, valendo ou não. `MAX_PENDING` sozinho deixa pedir e
 * cancelar sem parar, e criar e excluir horário fixo grava milhares de linhas por vez: cada
 * volta fica para sempre na agenda e gasta a cota do banco, que é de todas as quadras.
 */
export const MAX_PER_DAY = { phoneInArena: 12, arena: 300, recurring: 60 } as const;
const DAY_MS = 24 * 60 * 60_000;

/** Dados de uma reserva nova. ID, token e txid são gerados aqui. */
export interface NewBooking {
  arenaId: string;
  /** Precisa ser uma quadra desta arena: confira antes, ou o banco recusa com erro. */
  courtId: string;
  startsAt: number;
  durationMinutes: number;
  /** `solicitada` para pedido da página; `confirmada` para reserva feita pelo dono. */
  status: "solicitada" | "confirmada";
  origin: "online" | "manual";
  customerName: string;
  customerPhone: string | null;
  note: string | null;
  priceCents: number;
  /** Prazo do pedido, em milissegundos UTC. Nulo não vence. */
  expiresAt: number | null;
  /** Chave de idempotência enviada por quem criou. */
  requestId: string;
}

/** Qual limite barrou o pedido: o telefone ou a arena, em espera ou nas últimas 24 horas. */
export type ReachedLimit = "phone" | "arena" | "phoneToday" | "arenaToday";

export type OccupyResult =
  /** `replayed`: a mesma `requestId` já tinha criado esta reserva; nada mudou agora. */
  | { ok: true; booking: Booking; replayed: boolean }
  | { ok: false; code: "slot_taken" | "request_id_reused" }
  | { ok: false; code: "too_many_pending"; reached: ReachedLimit };

/**
 * Cria a reserva e ocupa os blocos dela, ou não faz nada. Pedido vencido que estava no
 * caminho vira `expirada` e solta todos os blocos na mesma transação.
 *
 * `solicitada` respeita `MAX_PENDING` e `MAX_PER_DAY`, conferidos na própria gravação: pedidos
 * simultâneos não passam juntos pela última vaga. Reserva do dono não tem limite.
 *
 * Não confere funcionamento, antecedência nem preço: use `canBook` e `bookingPriceCents`
 * antes. Horário fora da grade lança `ScheduleError`.
 */
export async function occupySlots(
  db: Db,
  { durationMinutes, ...data }: NewBooking,
  now: number,
): Promise<OccupyResult> {
  const booking = buildBooking({ ...data, recurringBookingId: null }, durationMinutes, now);
  const slots = slotsJson([booking]);
  const sameRequest = and(
    eq(bookings.arenaId, booking.arenaId),
    eq(bookings.requestId, data.requestId),
  );
  const limit = booking.status === "solicitada" ? limitReached(booking, now) : sql`null`;
  const [, , inserted, , existing] = await db.batch([
    expireOverdue(db, slots, now),
    dropStaleSlots(db, slots),
    db
      .insert(bookings)
      .select(
        selectRows(
          bookings,
          [booking],
          sql`${isFree(slots)} and ${limit} is null
            and not exists (select 1 from ${bookings} where ${sameRequest})`,
        ),
      )
      .returning({ id: bookings.id }),
    insertSlots(db, slots),
    db.select().from(bookings).where(sameRequest),
  ]);
  if (inserted.length > 0) return { ok: true, booking, replayed: false };

  const [previous] = existing;
  if (!previous) {
    // Só para explicar a recusa, que já aconteceu.
    const { reached } = await db.get<{ reached: ReachedLimit | null }>(
      sql`select ${limit} as reached`,
    );
    return reached
      ? { ok: false, code: "too_many_pending", reached }
      : { ok: false, code: "slot_taken" };
  }
  const isSame =
    previous.courtId === booking.courtId &&
    previous.startsAt === booking.startsAt &&
    previous.endsAt === booking.endsAt;
  return isSame
    ? { ok: true, booking: previous, replayed: true }
    : { ok: false, code: "request_id_reused" };
}

/** Horário fixo novo. ID e datas de controle são gerados aqui. */
export type NewRecurringBooking = Omit<
  RecurringBooking,
  "id" | "cancelledAt" | "createdAt" | "updatedAt"
>;

export type OccupyRecurringResult =
  | { ok: true; recurring: RecurringBooking; replayed: boolean }
  /** `limit_reached`: a arena já criou `MAX_PER_DAY.recurring`, contando os excluídos. */
  | { ok: false; code: "slot_taken" | "limit_reached" };

/**
 * Cria o horário fixo e uma reserva confirmada para cada data, tudo ou nada. Se alguma
 * data tiver sido ocupada desde que `weeklyOccurrences` a apontou como livre, devolve
 * `slot_taken`: refaça a conta e mostre os conflitos.
 *
 * É uma chamada só ao banco: criar 53 datas uma a uma passaria do limite de consultas
 * por requisição do plano grátis.
 */
export async function occupyRecurringSlots(
  db: Db,
  data: NewRecurringBooking,
  occurrences: readonly { startsAt: number; priceCents: number }[],
  now: number,
): Promise<OccupyRecurringResult> {
  const recurring: RecurringBooking = {
    ...data,
    id: newId(),
    cancelledAt: null,
    createdAt: now,
    updatedAt: now,
  };
  const { arenaId, courtId, customerName, customerPhone, note } = data;
  const rows = occurrences.map((occurrence) =>
    buildBooking(
      {
        ...occurrence,
        arenaId,
        courtId,
        customerName,
        customerPhone,
        note,
        status: "confirmada",
        origin: "fixo",
        expiresAt: null,
        requestId: null,
        recurringBookingId: recurring.id,
      },
      data.durationMinutes,
      now,
    ),
  );
  const slots = slotsJson(rows);
  const sameRequest = and(
    eq(recurringBookings.arenaId, arenaId),
    eq(recurringBookings.requestId, data.requestId),
  );
  const hasRoom = sql`(select count(*) from ${recurringBookings}
    where ${recurringBookings.arenaId} = ${arenaId}
      and ${recurringBookings.createdAt} > ${now - DAY_MS}) < ${MAX_PER_DAY.recurring}`;
  const [, , inserted, , , existing] = await db.batch([
    expireOverdue(db, slots, now),
    dropStaleSlots(db, slots),
    db
      .insert(recurringBookings)
      .select(
        selectRows(
          recurringBookings,
          [recurring],
          sql`${isFree(slots)} and ${hasRoom}
            and not exists (select 1 from ${recurringBookings} where ${sameRequest})`,
        ),
      )
      .returning({ id: recurringBookings.id }),
    // As datas só entram se o horário fixo entrou na linha de cima.
    db.insert(bookings).select(
      selectRows(
        bookings,
        rows,
        sql`exists (select 1 from ${recurringBookings}
          where ${recurringBookings.id} = ${recurring.id})`,
      ),
    ),
    insertSlots(db, slots),
    db.select().from(recurringBookings).where(sameRequest),
  ]);
  if (inserted.length > 0) return { ok: true, recurring, replayed: false };
  const [previous] = existing;
  if (previous) return { ok: true, recurring: previous, replayed: true };
  // Só para explicar a recusa, que já aconteceu.
  const { room } = await db.get<{ room: number }>(sql`select ${hasRoom} as room`);
  return { ok: false, code: room ? "slot_taken" : "limit_reached" };
}

/** O que pode mudar junto com o estado, na mesma gravação: ou muda tudo, ou nada. */
export type BookingDetails = Partial<Pick<Booking, "note" | "paidAt">>;

/**
 * Recusa ou cancela as reservas e solta os blocos delas. Devolve os IDs que mudaram; os
 * que já estavam em um estado final ficam de fora e não são erro. Repetir não faz nada, nem
 * com os `details`.
 */
export async function releaseSlots(
  db: Db,
  bookingIds: readonly string[],
  to: "recusada" | "cancelada",
  now: number,
  details: BookingDetails = {},
): Promise<string[]> {
  const ids = sql`(select value from json_each(${JSON.stringify(bookingIds)}))`;
  const allowed = BOOKING_STATUSES.filter((from) => canTransitionBooking(from, to).ok);
  const [released] = await db.batch([
    db
      .update(bookings)
      .set({ ...details, status: to, updatedAt: now })
      .where(and(inArray(bookings.id, ids), inArray(bookings.status, allowed)))
      .returning({ id: bookings.id }),
    db.delete(bookingSlots).where(
      inArray(
        bookingSlots.bookingId,
        db
          .select({ id: bookings.id })
          .from(bookings)
          .where(and(inArray(bookings.id, ids), inArray(bookings.status, FREEING))),
      ),
    ),
  ]);
  return released.map(({ id }) => id);
}

export type ConfirmResult =
  /** `replayed`: já estava confirmada; nada mudou agora, nem os `details`. */
  | { ok: true; booking: Booking; replayed: boolean }
  | { ok: false; code: "not_found" | "request_expired" | "invalid_transition" };

/**
 * Confirma um pedido que ainda está no prazo. Confirmar de novo devolve a mesma reserva.
 * O prazo é conferido na própria gravação: entre ler e gravar, ele pode acabar e o horário
 * passar para outra pessoa.
 */
export async function confirmBooking(
  db: Db,
  bookingId: string,
  now: number,
  details: BookingDetails = {},
): Promise<ConfirmResult> {
  const [[confirmed], [current]] = await db.batch([
    db
      .update(bookings)
      .set({ ...details, status: "confirmada", updatedAt: now })
      .where(
        and(
          eq(bookings.id, bookingId),
          eq(bookings.status, "solicitada"),
          not(isOverdue(now)),
        ),
      )
      .returning(),
    db.select().from(bookings).where(eq(bookings.id, bookingId)),
  ]);
  if (confirmed) return { ok: true, booking: confirmed, replayed: false };
  if (!current) return { ok: false, code: "not_found" };
  if (current.status === "confirmada") return { ok: true, booking: current, replayed: true };
  const expired = current.status === "solicitada" || current.status === "expirada";
  return { ok: false, code: expired ? "request_expired" : "invalid_transition" };
}

/**
 * Marca uma reserva confirmada como concluída. Os blocos ficam, porque o jogo aconteceu.
 * Devolve `undefined` se ela não estava confirmada, e aí nada muda.
 */
export async function completeBooking(
  db: Db,
  bookingId: string,
  now: number,
  details: BookingDetails = {},
): Promise<Booking | undefined> {
  const [completed] = await db
    .update(bookings)
    .set({ ...details, status: "concluida", updatedAt: now })
    .where(and(eq(bookings.id, bookingId), eq(bookings.status, "confirmada")))
    .returning();
  return completed;
}

export interface BusyInterval extends Interval {
  courtId: string;
  bookingId: string;
}

/**
 * O que ocupa as quadras no período, para `availableStarts`, `canBook` e
 * `weeklyOccurrences`. Pedido vencido não conta. Não traz dados de quem reservou.
 */
export async function busyIntervals(
  db: Db,
  courtIds: readonly string[],
  { startsAt, endsAt }: Interval,
  now: number,
): Promise<BusyInterval[]> {
  return db
    .select({
      courtId: bookings.courtId,
      bookingId: bookings.id,
      startsAt: bookings.startsAt,
      endsAt: bookings.endsAt,
    })
    .from(bookings)
    .where(
      and(
        inArray(bookings.courtId, [...courtIds]),
        // Reserva dura até 24 horas; o limite de baixo deixa o banco usar o índice.
        gt(bookings.startsAt, startsAt - 24 * 60 * 60_000),
        lt(bookings.startsAt, endsAt),
        gt(bookings.endsAt, startsAt),
        inArray(bookings.status, BOOKING_STATUSES.filter(occupiesCourt)),
        not(isOverdue(now)),
      ),
    )
    .orderBy(bookings.startsAt);
}

// --- Peças do SQL ---

/** Estados que não seguram horário. */
const FREEING = BOOKING_STATUSES.filter((status) => !occupiesCourt(status));

/** O mesmo que `isRequestExpired` do core, em SQL. */
const isOverdue = (now: number) =>
  sql`(${bookings.status} = 'solicitada' and ${bookings.expiresAt} is not null
    and ${bookings.expiresAt} <= ${now})`;

/**
 * Qual limite um pedido novo encontraria, ou nulo. Lê só os pedidos no prazo e os das últimas
 * 24 horas, por `bookings_pending_idx` e `bookings_online_idx`: o estado e a origem vão
 * escritos no SQL, iguais aos dos índices, para o SQLite poder usá-los.
 */
const limitReached = (
  { arenaId, customerPhone }: Pick<Booking, "arenaId" | "customerPhone">,
  now: number,
): SQL => {
  const samePhone = sql`${bookings.customerPhone} = ${customerPhone}`;
  const sameArena = sql`${bookings.arenaId} = ${arenaId}`;
  const atLimit = (filter: SQL, max: number) => sql`count(*) filter (where ${filter}) >= ${max}`;
  return sql`coalesce(
    (select case
      when ${atLimit(sql`${samePhone} and ${sameArena}`, MAX_PENDING.phoneInArena)} then 'phone'
      when ${atLimit(samePhone, MAX_PENDING.phone)} then 'phone'
      when ${atLimit(sameArena, MAX_PENDING.arena)} then 'arena'
    end
    from ${bookings}
    where ${bookings.status} = 'solicitada' and ${bookings.expiresAt} > ${now}),
    (select case
      when ${atLimit(samePhone, MAX_PER_DAY.phoneInArena)} then 'phoneToday'
      when count(*) >= ${MAX_PER_DAY.arena} then 'arenaToday'
    end
    from ${bookings}
    where ${bookings.origin} = 'online' and ${sameArena}
      and ${bookings.createdAt} > ${now - DAY_MS}))`;
};

function buildBooking(
  data: Omit<Booking, "id" | "token" | "txid" | "endsAt" | "paidAt" | "createdAt" | "updatedAt">,
  durationMinutes: number,
  now: number,
): Booking {
  return {
    ...data,
    id: newId(),
    token: newId(),
    txid: newId(),
    endsAt: data.startsAt + durationMinutes * 60_000,
    paidAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

/** Blocos de todas as reservas: [{ courtId, startsAt, bookingId }]. */
const slotsJson = (rows: readonly Booking[]) =>
  JSON.stringify(
    rows.flatMap(({ id, courtId, startsAt, endsAt }) =>
      bookingBlocks(startsAt, (endsAt - startsAt) / 60_000).map((block) => ({
        courtId,
        startsAt: block,
        bookingId: id,
      })),
    ),
  );

/**
 * Blocos já gravados que coincidem com os pedidos. `cross join` obriga o SQLite a partir
 * da lista pequena e buscar cada bloco pela chave, em vez de ler a tabela toda.
 */
const clashing = (slots: string) => sql`
  json_each(${slots}) wanted cross join ${bookingSlots}
    on ${bookingSlots.courtId} = wanted.value ->> 'courtId'
    and ${bookingSlots.startsAt} = wanted.value ->> 'startsAt'`;

const isFree = (slots: string) => sql`not exists (select 1 from ${clashing(slots)})`;

const expireOverdue = (db: Db, slots: string, now: number) =>
  db
    .update(bookings)
    .set({ status: "expirada", updatedAt: now })
    .where(
      and(
        isOverdue(now),
        inArray(bookings.id, sql`(select ${bookingSlots.bookingId} from ${clashing(slots)})`),
      ),
    );

/** Solta a reserva vencida inteira, e não só os blocos que coincidem. */
const dropStaleSlots = (db: Db, slots: string) =>
  db.delete(bookingSlots).where(
    inArray(
      bookingSlots.bookingId,
      db
        .select({ id: bookings.id })
        .from(bookings)
        .where(
          and(
            inArray(bookings.status, FREEING),
            inArray(
              bookings.id,
              sql`(select ${bookingSlots.bookingId} from ${clashing(slots)})`,
            ),
          ),
        ),
    ),
  );

/** Só ocupa para reserva que entrou: a que foi recusada não existe na tabela. */
const insertSlots = (db: Db, slots: string) =>
  db.insert(bookingSlots).select(
    sql`select value ->> 'courtId', value ->> 'startsAt', value ->> 'bookingId'
      from json_each(${slots})
      where exists (select 1 from ${bookings} where ${bookings.id} = value ->> 'bookingId')`,
  );
