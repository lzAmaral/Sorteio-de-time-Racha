import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** Métricas do funil. Sem dado pessoal, IP ou identificador de aparelho. */
export const usageEvents = sqliteTable(
  "usage_events",
  {
    /** `requestId` de quem enviou, ou `newId()` se nasceu no servidor. */
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    origin: text("origin"),
    /** Sem chave estrangeira: métrica não pode falhar por causa de outra tabela. */
    arenaId: text("arena_id"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("usage_events_created_idx").on(table.createdAt, table.name)],
);
