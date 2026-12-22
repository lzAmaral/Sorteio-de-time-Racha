import { ownerRoutes } from "./owner";
import { publicRoutes } from "./public";

export { bookingArenaId, recurringBookingArenaId } from "./ownership";
export { findGame, provideRachaToken } from "./public/link";
export type { BookedGame } from "./public/link";
export { busyIntervals } from "./slots";

/** `public/` é da T06 e `owner/` é da T07. O que as duas usam fica em `slots.ts`. */
export const bookingsRoutes = [...publicRoutes, ...ownerRoutes];
