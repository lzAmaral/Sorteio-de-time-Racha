import { integer, text } from "drizzle-orm/sqlite-core";
import { newId } from "../ids";

/*
 * Convenções das nossas tabelas (as do better-auth seguem o padrão dele):
 * - instante: inteiro em milissegundos UTC, como no core e nos contratos;
 * - dinheiro: inteiro em centavos, coluna terminada em `_cents`;
 * - ID e token: `newId()`, nunca sequencial;
 * - `request_id`: chave de idempotência enviada por quem cria.
 */

export const id = () => text("id").primaryKey().$defaultFn(newId);

export const createdAt = () =>
  integer("created_at").notNull().$defaultFn(() => Date.now());

export const updatedAt = () =>
  integer("updated_at")
    .notNull()
    .$defaultFn(() => Date.now())
    .$onUpdate(() => Date.now());
