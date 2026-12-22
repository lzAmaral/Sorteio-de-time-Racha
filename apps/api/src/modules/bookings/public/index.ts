import {
  cancelBookingByLink,
  getAvailability,
  getBookingByLink,
  requestBooking,
} from "@racha/contracts";
import { notImplemented, route } from "../../../route";

/** Rotas de quem aluga, sem conta (T06). */
export const publicRoutes = [
  route(getAvailability, notImplemented),
  route(requestBooking, notImplemented),
  route(getBookingByLink, notImplemented),
  route(cancelBookingByLink, notImplemented),
];
