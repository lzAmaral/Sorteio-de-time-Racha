import type { Access, Account, OwnedResource } from "@racha/contracts";
import { createDb } from "@racha/db";
import type { Db } from "@racha/db";
import type { Context, MiddlewareHandler } from "hono";
import type { AppEnv } from "../env";
import { ApiError } from "../errors";
import { courtArenaId, isArenaOwner } from "../modules/arenas";
import { purchaseArenaId } from "../modules/billing";
import { bookingArenaId, recurringBookingArenaId } from "../modules/bookings";

/** Diz quem está chamando, ou `null` se ninguém entrou na conta. */
export type CurrentAccount = (c: Context<AppEnv>) => Promise<Account | null>;

/** Quadra a que cada recurso pertence. Recurso novo em `OwnedResource` obriga uma linha. */
const ARENA_OF: Record<
  OwnedResource,
  (db: Db, id: string) => Promise<string | undefined>
> = {
  arena: async (_db, id) => id,
  court: courtArenaId,
  booking: bookingArenaId,
  recurringBooking: recurringBookingArenaId,
  purchase: purchaseArenaId,
};

const isOpen = (access: Access) => access === "public" || access === "signed";

/** Rota que não é aberta exige conta, antes de olhar qualquer outra coisa. */
export function requireAccount(
  access: Access,
  currentAccount: CurrentAccount,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (!isOpen(access)) {
      const account = await currentAccount(c);
      if (!account) throw new ApiError("unauthenticated");
      c.set("account", account);
    }
    await next();
  };
}

/**
 * Rota com dono: o recurso precisa ser de uma quadra da conta. Inexistente e de outra conta
 * dão o mesmo 404. O ID vem de `:id` ou, sem ele, de `arenaId` no corpo.
 */
export function requireOwner(access: Access): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (typeof access === "object") {
      const { params, body } = c.var.input as {
        params?: { id?: string };
        body?: { arenaId?: string };
      };
      const id = params?.id ?? body?.arenaId;
      const account = c.var.account;
      if (!id || !account) throw new Error("Rota com dono sem ID ou sem conta");

      const db = createDb(c.env.DB);
      const arenaId = await ARENA_OF[access.ownerOf](db, id);
      if (!arenaId || !(await isArenaOwner(db, arenaId, account.id))) {
        throw new ApiError("not_found");
      }
    }
    await next();
  };
}
