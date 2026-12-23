import type { Account } from "@racha/contracts";

/** Limites por aparelho (wrangler.jsonc). */
export type RateLimitName =
  | "RATE_LIMIT_READ"
  | "RATE_LIMIT_WRITE"
  | "RATE_LIMIT_BULK"
  | "RATE_LIMIT_BOOKING"
  | "RATE_LIMIT_LOGIN"
  | "RATE_LIMIT_PURCHASE"
  | "RATE_LIMIT_EVENT";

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
} & {
  /** Opcionais: sem um deles, a API responde sem aquele limite. */
  [Name in RateLimitName]?: RateLimit;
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
