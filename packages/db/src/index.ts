import { drizzle } from "drizzle-orm/d1";

export { newId } from "./ids";
export { selectRows } from "./rows";

/**
 * Acesso ao banco. As tabelas ficam em `@racha/db/<módulo>`, e cada módulo da API só
 * importa as suas (ADR-0008); o CI confere.
 */
export const createDb = (d1: D1Database) => drizzle(d1);

export type Db = ReturnType<typeof createDb>;
