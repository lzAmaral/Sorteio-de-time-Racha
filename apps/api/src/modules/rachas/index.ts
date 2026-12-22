import { createRacha, getRacha, putAttendance } from "@racha/contracts";
import { notImplemented, route } from "../../route";

export const rachasRoutes = [
  route(createRacha, notImplemented),
  route(getRacha, notImplemented),
  route(putAttendance, notImplemented),
];
