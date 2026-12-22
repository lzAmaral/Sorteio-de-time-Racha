import * as contracts from "@racha/contracts";
import { route } from "../../../route";
import { readAgenda, toBooking } from "./agenda";
import { changeBooking, createManualBooking } from "./bookings";
import { cancelRecurringBooking, createRecurringBooking } from "./recurring";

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

  route(contracts.createRecurringBooking, ({ params, body, db, now }) =>
    createRecurringBooking(db, params.id, body, now),
  ),

  route(contracts.deleteRecurringBooking, async ({ params, db, now }) => ({
    id: params.id,
    cancelledCount: await cancelRecurringBooking(db, params.id, now),
  })),
];
