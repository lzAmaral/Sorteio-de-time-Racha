import type { Account } from "@racha/contracts";

export type Bindings = {
  /** Arquivos estáticos gerados pelo Next (`apps/web/out`). */
  ASSETS: Fetcher;
  CF_VERSION_METADATA: WorkerVersionMetadata;
  DB: D1Database;
  /**
   * Login do dono (README, "Login com Google"). Sem as quatro, só o login fica fora: o
   * site, o sorteio e as rotas públicas funcionam.
   */
  PUBLIC_URL?: string;
  BETTER_AUTH_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** AbacatePay (mensalidade). Faltando uma das três, só a compra fica fora do ar. */
  ABACATEPAY_API_KEY?: string;
  ABACATEPAY_WEBHOOK_SECRET?: string;
  ABACATEPAY_WEBHOOK_HMAC_KEY?: string;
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
