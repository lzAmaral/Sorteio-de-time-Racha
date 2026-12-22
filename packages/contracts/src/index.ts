/**
 * Contratos entre a web e a API: única ponte entre as duas (ADR-0008).
 *
 * Cada arquivo tem os schemas e as rotas de um módulo. Na página pública de reserva use
 * só `import type`: assim o Zod não entra no JavaScript dela.
 *
 * Nos schemas, importe com `import * as z from "zod"`. Com `import { z }` o empacotador leva
 * também as mensagens de todos os idiomas: mais 560 KB.
 */
export * from "./arenas";
export * from "./billing";
export * from "./bookings";
export {
  cents,
  id,
  instant,
  localDate,
  localTime,
  phone,
  requestId,
  slug,
  token,
  weekday,
} from "./common";
export * from "./endpoint";
export * from "./errors";
export * from "./events";
export * from "./health";
export * from "./identity";
export * from "./rachas";
