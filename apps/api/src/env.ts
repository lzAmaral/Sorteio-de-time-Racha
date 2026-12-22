import type { Account } from "@racha/contracts";

export type Bindings = {
  /** Arquivos estáticos gerados pelo Next (`apps/web/out`). */
  ASSETS: Fetcher;
  CF_VERSION_METADATA: WorkerVersionMetadata;
  DB: D1Database;
};

export type AppEnv = {
  Bindings: Bindings;
  Variables: {
    /** Conta de quem chamou. Só existe em rota que exige conta. */
    account?: Account;
    /** Entrada já validada pelo contrato da rota. */
    input: { params: unknown; query: unknown; body: unknown };
  };
};
