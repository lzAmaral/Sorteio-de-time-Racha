import * as contracts from "@racha/contracts";
import { notImplemented, route } from "../../../route";
import { readAgenda, toBooking } from "./agenda";
import { changeBooking, createManualBooking } from "./bookings";

/** Rotas do dono da quadra (T07). Nenhuma olha a mensalidade: vencida, a agenda continua. */
export const ownerRoutes = [
  route(contracts.getAgenda, ({ params, query, db, now }) =>
    readAgenda(db, params.id, query, now),
  ),

  route(contracts.createManualBooking, async ({ params, body, db, now }) =>
    toBooking(await createManualBooking(db, params.id, body, now), now),
  ),

  route(contracts.updateBooking, async ({ params, body, db, now }) =>
    toBooking(await changeBooking(db, params.id, body, now), now),
  ),

  route(contracts.createRecurringBooking, notImplemented),
  route(contracts.deleteRecurringBooking, notImplemented),
];
