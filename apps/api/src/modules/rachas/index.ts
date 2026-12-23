import { createRacha, getRacha, putAttendance, updateRacha } from "@racha/contracts";
import { route } from "../../route";
import { findGame, provideRachaToken } from "../bookings";
import { listAttendances, saveAttendance } from "./attendance";
import { changeList, ensureList, findList, findListToken, requireOpen, showList } from "./list";

// A reserva mostra o link da lista sem que `bookings` importe este módulo.
provideRachaToken(findListToken);

export const rachasRoutes = [
  route(createRacha, async ({ params, body, db, now }) => {
    const game = await findGame(db, params, now);
    const list = await ensureList(db, game, body.maxPlayers, now);
    return showList(db, list, game, await listAttendances(db, list.id));
  }),

  route(updateRacha, async ({ params, body, db, now }) => {
    const game = await findGame(db, params, now);
    const { list, answers } = await changeList(db, game, body, now);
    return showList(db, list, game, answers);
  }),

  route(getRacha, async ({ params, db, now }) => {
    const list = await findList(db, params.token);
    const [game, answers] = await Promise.all([
      findGame(db, { id: list.bookingId }, now),
      listAttendances(db, list.id),
    ]);
    return showList(db, list, game, answers);
  }),

  route(putAttendance, async ({ params, body, db, now }) => {
    const list = await findList(db, params.token);
    const game = await findGame(db, { id: list.bookingId }, now);
    requireOpen(game, now);
    const { attendanceId, answers } = await saveAttendance(db, list.id, body, now);
    return { attendanceId, racha: await showList(db, list, game, answers) };
  }),
];
