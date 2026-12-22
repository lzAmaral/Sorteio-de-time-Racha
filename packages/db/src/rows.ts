import { getTableColumns, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";

/**
 * Grava uma lista de qualquer tamanho: `db.insert(tabela).select(selectRows(tabela, linhas))`.
 *
 * O D1 aceita até 100 parâmetros por consulta, e `values([...])` gasta um por coluna de
 * cada linha: 21 faixas de preço já não cabem. Aqui a lista vai como JSON, em um só. Lista
 * vazia não grava nada, enquanto `values([])` lança erro.
 *
 * Com `condition`, grava todas as linhas ou nenhuma. Toda coluna precisa vir preenchida,
 * porque os padrões do schema não se aplicam. Não serve para as tabelas do better-auth,
 * que usam `Date`.
 */
export function selectRows<T extends SQLiteTable>(
  table: T,
  rows: readonly T["$inferSelect"][],
  condition: SQL = sql`true`,
): SQL {
  // O Drizzle lista as colunas do `insert` nesta mesma ordem.
  const values = Object.keys(getTableColumns(table)).map((key) => sql`value ->> ${key}`);
  return sql`select ${sql.join(values, sql`, `)} from json_each(${JSON.stringify(rows)})
    where ${condition}`;
}
