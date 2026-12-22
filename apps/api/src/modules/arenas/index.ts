import * as contracts from "@racha/contracts";
import { ApiError } from "../../errors";
import { route } from "../../route";
import { courtArenaId } from "./ownership";
import { findCourt, findPublishedArena, listArenas, readArena } from "./read";
import {
  archiveCourt,
  createArena,
  createCourt,
  publishArena,
  updateArena,
  updateCourt,
} from "./write";

export { courtArenaId, isArenaOwner } from "./ownership";
export { findBookingPlace, findCourt, findPublishedArena } from "./read";
export type { BookingPlace, PublishedArena } from "./read";

/** O que a consulta achou, ou 404. */
function found<T>(value: T | undefined): T {
  if (value === undefined) throw new ApiError("not_found");
  return value;
}

export const arenasRoutes = [
  route(contracts.listArenas, async ({ account, db }) => ({
    arenas: await listArenas(db, account.id),
  })),

  route(contracts.createArena, async ({ account, body, db, now }) =>
    readArena(db, await createArena(db, account.id, body, now)),
  ),

  route(contracts.getArena, ({ params, db }) => readArena(db, params.id)),

  route(contracts.updateArena, async ({ params, body, db, now }) => {
    await updateArena(db, params.id, body, now);
    return readArena(db, params.id);
  }),

  route(contracts.publishArena, async ({ params, db, now }) => {
    await publishArena(db, params.id, now);
    return readArena(db, params.id);
  }),

  route(contracts.createCourt, async ({ params, body, db, now }) =>
    found(await findCourt(db, params.id, await createCourt(db, params.id, body, now))),
  ),

  route(contracts.updateCourt, async ({ params, body, db, now }) => {
    const arenaId = found(await courtArenaId(db, params.id));
    await updateCourt(db, params.id, body, now);
    return found(await findCourt(db, arenaId, params.id));
  }),

  route(contracts.deleteCourt, async ({ params, db, now }) => {
    await archiveCourt(db, params.id, now);
    return { id: params.id };
  }),

  route(contracts.getPublicArena, async ({ params, db, now }) => {
    const arena = found(await findPublishedArena(db, params.slug, now));
    const { id: _, minLeadMinutes: __, courts, ...page } = arena;
    return { ...page, courts: courts.map(({ id, name }) => ({ id, name })) };
  }),
];
