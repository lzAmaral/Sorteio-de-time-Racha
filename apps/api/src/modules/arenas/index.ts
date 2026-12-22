import {
  createArena,
  createCourt,
  deleteCourt,
  getArena,
  getPublicArena,
  listArenas,
  publishArena,
  updateArena,
  updateCourt,
} from "@racha/contracts";
import { notImplemented, route } from "../../route";

export { courtArenaId, isArenaOwner } from "./ownership";

export const arenasRoutes = [
  route(listArenas, notImplemented),
  route(createArena, notImplemented),
  route(getArena, notImplemented),
  route(updateArena, notImplemented),
  route(publishArena, notImplemented),
  route(createCourt, notImplemented),
  route(updateCourt, notImplemented),
  route(deleteCourt, notImplemented),
  route(getPublicArena, notImplemented),
];
