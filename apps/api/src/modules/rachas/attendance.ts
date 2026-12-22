import { MAX_ATTENDANCES } from "@racha/contracts";
import type { attendanceInput } from "@racha/contracts";
import { newId, selectRows } from "@racha/db";
import type { Db } from "@racha/db";
import { attendances } from "@racha/db/rachas";
import { and, eq, isNull, sql } from "drizzle-orm";
import type * as z from "zod";
import { ApiError } from "../../errors";

/** Uma resposta, sem o identificador do aparelho: ele só entra em condição de busca. */
export type Attendance = Pick<
  typeof attendances.$inferSelect,
  "name" | "goalkeeper" | "going"
>;

/** Todas as respostas, na ordem de confirmação. */
export const listAttendances = (db: Db, rachaId: string) =>
  db
    .select({
      name: attendances.name,
      goalkeeper: attendances.goalkeeper,
      going: attendances.going,
    })
    .from(attendances)
    .where(eq(attendances.rachaId, rachaId))
    .orderBy(attendances.confirmedAt);

/**
 * Grava a resposta do aparelho e devolve a lista já com ela, em uma transação. Quem repete
 * ou corrige o nome mantém o lugar na fila; quem desiste e volta vai para o fim.
 */
export async function saveAttendance(
  db: Db,
  rachaId: string,
  { deviceId, name, goalkeeper, going }: z.output<typeof attendanceInput>,
  now: number,
): Promise<Attendance[]> {
  const ofList = eq(attendances.rachaId, rachaId);
  const ofDevice = and(ofList, eq(attendances.deviceId, deviceId));
  const answer = { name, goalkeeper, going, updatedAt: now };
  const row = { ...answer, id: newId(), rachaId, deviceId, confirmedAt: null, createdAt: now };

  const [saved, , list] = await db.batch([
    db
      .insert(attendances)
      .select(
        selectRows(
          attendances,
          [row],
          sql`exists (select 1 from ${attendances} where ${ofDevice})
            or (select count(*) from ${attendances} where ${ofList}) < ${MAX_ATTENDANCES}`,
        ),
      )
      .onConflictDoUpdate({
        target: [attendances.rachaId, attendances.deviceId],
        set: { ...answer, ...(!going && { confirmedAt: null }) },
      })
      .returning({ id: attendances.id }),
    // A vez é dada na gravação, depois de todos que já estão na fila. Pela hora do pedido,
    // um que chegou antes e gravou depois tiraria a vaga de quem já leu que está dentro.
    db
      .update(attendances)
      .set({
        confirmedAt: sql`max(${now}, 1 + coalesce(
          (select max(${attendances.confirmedAt}) from ${attendances} where ${ofList}), 0))`,
      })
      .where(and(ofDevice, eq(attendances.going, true), isNull(attendances.confirmedAt))),
    listAttendances(db, rachaId),
  ]);
  if (saved.length === 0) {
    throw new ApiError("limit_reached", `Essa lista já tem ${MAX_ATTENDANCES} respostas.`);
  }
  return list;
}
