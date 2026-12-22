import {
  createManualBooking,
  createRecurringBooking,
  deleteRecurringBooking,
  getAgenda,
  updateBooking,
} from "@racha/contracts";
import { notImplemented, route } from "../../../route";

/** Rotas do dono da quadra (T07). */
export const ownerRoutes = [
  route(getAgenda, notImplemented),
  route(createManualBooking, notImplemented),
  route(updateBooking, notImplemented),
  route(createRecurringBooking, notImplemented),
  route(deleteRecurringBooking, notImplemented),
];
