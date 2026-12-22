import { sendEvent } from "@racha/contracts";
import { notImplemented, route } from "../../route";

export const eventsRoutes = [route(sendEvent, notImplemented)];
