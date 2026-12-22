import type { Db } from "@racha/db";
import { bookings, recurringBookings } from "@racha/db/bookings";
import { eq } from "drizzle-orm";

export async function bookingArenaId(db: Db, id: string): Promise<string | undefined> {
  const row = await db
    .select({ arenaId: bookings.arenaId })
    .from(bookings)
    .where(eq(bookings.id, id))
    .get();
  return row?.arenaId;
}

export async function recurringBookingArenaId(
  db: Db,
  id: string,
): Promise<string | undefined> {
  const row = await db
    .select({ arenaId: recurringBookings.arenaId })
    .from(recurringBookings)
    .where(eq(recurringBookings.id, id))
    .get();
  return row?.arenaId;
}
