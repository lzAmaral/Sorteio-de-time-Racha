import { createDb } from "@racha/db";
import * as schema from "@racha/db/identity";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
// Sem o Kysely, que só serve para quem não usa um adaptador.
import { betterAuth } from "better-auth/minimal";
import { DrizzleQueryError } from "drizzle-orm";
import type { Bindings } from "../../env";

const DAY = 24 * 60 * 60;

export const LOGIN_VARIABLES = [
  "PUBLIC_URL",
  "BETTER_AUTH_SECRET",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
] as const;

type LoginEnv = Bindings & Record<(typeof LOGIN_VARIABLES)[number], string>;

/** Endereço em HTTPS, ou local. Sem HTTPS, o cookie da sessão viajaria aberto. */
function isPublicUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const { protocol, hostname } = new URL(value);
  return protocol === "https:" || hostname === "localhost" || hostname === "127.0.0.1";
}

/** Nomes das variáveis que faltam ou não servem. Vazio: dá para entrar na conta. */
export function missingLoginVariables(env: Bindings): string[] {
  return LOGIN_VARIABLES.filter((name) => {
    const value = env[name];
    if (!value) return true;
    if (name === "PUBLIC_URL") return !isPublicUrl(value);
    // Com segredo curto, dá para descobri-lo a partir de um cookie e forjar sessões.
    return name === "BETTER_AUTH_SECRET" && value.length < 32;
  });
}

/**
 * O better-auth põe nos detalhes do log o que não pode sair daqui: consulta com e-mail e
 * token, `state` do login. Fica só a mensagem dele, que é fixa, e o motivo do erro.
 */
function log(_level: string, message: string, ...details: unknown[]): void {
  const error = details.find((detail) => detail instanceof Error);
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  console.error("Login:", message, ...(cause ? ["|", cause.message] : []));
}

function createAuth(env: LoginEnv) {
  const { origin } = new URL(env.PUBLIC_URL);
  return betterAuth({
    appName: "VaiTerRacha",
    // Única origem aceita, tanto em quem chama quanto no destino depois do login. Com
    // HTTPS, os cookies saem `Secure`; `HttpOnly` e `SameSite=Lax` são o padrão.
    baseURL: origin,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(createDb(env.DB), { provider: "sqlite", schema }),
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        prompt: "select_account",
        // Só o fluxo com redirecionamento, que tem `state` e PKCE.
        disableIdTokenSignIn: true,
      },
    },
    session: {
      // Renova a cada dia de uso: só sai quem passa 30 dias sem abrir a agenda.
      expiresIn: 30 * DAY,
      updateAge: DAY,
      // Por 5 minutos, a sessão é lida do cookie assinado, sem ir ao banco. Em troca, uma
      // sessão encerrada em outro aparelho ainda vale por até 5 minutos nele.
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    account: {
      updateAccountOnSignIn: false,
      // Quem manda é a conta do Google, não o e-mail: endereço de empresa pode passar para
      // outra pessoa, que não pode herdar a quadra.
      accountLinking: { enabled: false },
    },
    databaseHooks: {
      // Guarda só o que usa: nada de token do Google, IP nem aparelho.
      account: {
        create: {
          before: async () => ({
            data: { accessToken: null, refreshToken: null, idToken: null },
          }),
        },
      },
      session: {
        create: { before: async () => ({ data: { ipAddress: null, userAgent: null } }) },
      },
    },
    // Quem limita é o `RATE_LIMIT_LOGIN`, antes de chegar aqui. O do better-auth guardaria o
    // IP no banco.
    rateLimit: { enabled: false },
    advanced: {
      ipAddress: { disableIpTracking: true },
      // Já são o padrão, menos com NODE_ENV=test: assim os testes conferem o que vai ao ar.
      disableCSRFCheck: false,
      disableOriginCheck: false,
    },
    onAPIError: {
      // Falha inesperada segue para o tratamento de erro da API.
      throw: true,
      // Quando a tela não informou `errorCallbackURL` ou ele se perdeu. Leva `?error=…`.
      errorURL: `${origin}/painel`,
    },
    logger: { log },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;

/**
 * Montar o better-auth é caro para fazer em toda requisição. O `env` é o mesmo enquanto a
 * instância do Worker vive e muda junto com as variáveis, então serve de chave.
 */
const instances = new WeakMap<Bindings, Auth>();

/** `undefined` enquanto o login não estiver configurado. */
export function getAuth(env: Bindings): Auth | undefined {
  let auth = instances.get(env);
  if (!auth && missingLoginVariables(env).length === 0) {
    auth = createAuth(env as LoginEnv);
    instances.set(env, auth);
  }
  return auth;
}
