import { localDayInterval, utcToLocal } from "@racha/core";
import { createDb, newId } from "@racha/db";
import type { Db } from "@racha/db";
import { usageEvents } from "@racha/db/schema";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { brasiliaDay, formatFunnel, funnelQuery } from "../scripts/funnel";
import type { FunnelRow } from "../scripts/funnel";
import { recordEvent } from "../src/modules/events";
import { startWorker } from "./support/worker";
import type { TestWorker } from "./support/worker";

let server: TestWorker;
let db: Db;

beforeAll(async () => {
  server = await startWorker();
  db = createDb(server.env.DB);
}, 60_000);

afterAll(() => server.close());
beforeEach(async () => void (await db.delete(usageEvents)));

const saved = () => db.select().from(usageEvents);

describe("funil do dia", () => {
  const funnel = async (day: string) =>
    (await server.env.DB.prepare(funnelQuery(day)).all<FunnelRow>()).results;

  it("vira o dia à meia-noite de Brasília, não à de Londres", async () => {
    const arenaId = newId();
    const at = (instant: string) =>
      recordEvent(db, { name: "quadra_criada", arenaId }, Date.parse(instant));
    await at("2027-01-05T02:59:59.999Z"); // 23:59 do dia 4
    await at("2027-01-05T03:00:00.000Z"); // 00:00 do dia 5
    await at("2027-01-06T02:59:59.999Z"); // 23:59 do dia 5
    await at("2027-01-06T03:00:00.000Z"); // 00:00 do dia 6

    const total = async (day: string) => (await funnel(day))[0]?.total;
    expect(await total("2027-01-04")).toBe(1);
    expect(await total("2027-01-05")).toBe(2);
    expect(await total("2027-01-06")).toBe(1);
    expect(await total("2027-01-07")).toBeUndefined();
  });

  it("usa o mesmo dia que o core", () => {
    for (const day of ["2027-01-01", "2027-02-28", "2028-02-29", "2027-12-31"]) {
      const { startsAt, endsAt } = localDayInterval(day);
      expect(funnelQuery(day)).toContain(`created_at >= ${startsAt} AND created_at < ${endsAt} `);
      for (const instant of [startsAt, endsAt - 1, endsAt]) {
        expect(brasiliaDay(instant)).toBe(utcToLocal(instant).date);
      }
    }
  });

  it.each(["2027-02-30", "2027-13-01", "05/01/2027", "2027-1-5", "hoje", "", "0; DROP TABLE x"])(
    "recusa a data %j",
    (day) => expect(() => funnelQuery(day)).toThrow("Data inválida"),
  );

  it("mostra os eventos na ordem do funil e a origem só das visitas", async () => {
    const now = Date.UTC(2027, 0, 5, 12);
    const arenaId = newId();
    await db.insert(usageEvents).values(
      [null, "whatsapp", "whatsapp", "instagram"].map((origin) => ({
        id: newId(),
        name: "oferta_vista",
        origin,
        createdAt: now,
      })),
    );
    await recordEvent(db, { name: "reserva_confirmada", arenaId }, now);
    await recordEvent(db, { name: "quadra_criada", arenaId, origin: "whatsapp" }, now);

    const lines = formatFunnel(await funnel("2027-01-05"))
      .split("\n")
      .map((line) => line.trim().replace(/\s{2,}/, ": "));
    expect(lines).toEqual([
      "Oferta vista: 4",
      "Quadra criada: 1",
      "Pix gerado: 0",
      "Mensalidade paga: 0",
      "Página publicada: 0",
      "Reserva pedida: 0",
      "Reserva confirmada: 1",
      "",
      "Origem das visitas (oferta vista)",
      "WhatsApp: 2",
      "Instagram: 1",
      "Google: 0",
      "Indicação: 0",
      "Direto: 0",
      "Outro: 0",
    ]);
  });

  it("só lê", async () => {
    await recordEvent(db, { name: "pix_gerado", arenaId: newId() }, Date.now());
    const before = await saved();
    const { meta } = await server.env.DB.prepare(funnelQuery(brasiliaDay(Date.now()))).all();
    expect(meta.changed_db).toBe(false);
    expect(await saved()).toEqual(before);
  });
});
