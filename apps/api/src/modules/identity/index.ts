import type { Context, Handler } from "hono";
import type { AppEnv } from "../../env";
import { ApiError } from "../../errors";
import type { CurrentAccount } from "../../middleware/auth";
import { getAuth, missingLoginVariables } from "./auth";
import type { Auth } from "./auth";

/**
 * Escrita que não saiu de uma página deste site. Reforça o `SameSite` do cookie contra CSRF:
 * em escrita, o navegador sempre informa a origem, então a falta dela também é recusada.
 */
const isForeignWrite = ({ req }: Context<AppEnv>, auth: Auth) =>
  req.method !== "GET" && req.method !== "HEAD" && req.header("Origin") !== auth.options.baseURL;

/**
 * Conta de quem está chamando, pela sessão do better-auth. Sem login configurado, ninguém
 * está em uma conta, e toda rota de dono responde 401.
 */
export const getCurrentAccount: CurrentAccount = async (c) => {
  const auth = getAuth(c.env);
  if (!auth || isForeignWrite(c, auth)) return null;

  const { headers, response } = await auth.api
    .getSession({ headers: c.req.raw.headers, returnHeaders: true })
    .catch(() => {
      // O motivo já foi para o log, sem o token. O erro original o traz.
      throw new ApiError("internal_error");
    });
  // Cookie renovado, ou apagado se a sessão acabou.
  for (const cookie of headers.getSetCookie()) c.header("Set-Cookie", cookie, { append: true });
  if (!response) return null;
  const { id, name, email } = response.user;
  return { id, name, email };
};

/**
 * O que a tela usa do better-auth. O resto dele responde 404: trocar dados da conta, ver
 * tokens do Google, ligar outra conta e listar sessões não têm uso aqui.
 */
const AUTH_ROUTES = new Set([
  "POST /api/auth/sign-in/social",
  "GET /api/auth/callback/google",
  "GET /api/auth/get-session",
  "POST /api/auth/sign-out",
]);

/** `/api/auth/*`, com os formatos de entrada, saída e erro do better-auth. */
export const handleAuth: Handler<AppEnv> = (c) => {
  const auth = getAuth(c.env);
  if (!auth) {
    console.error("Login desligado. Confira:", missingLoginVariables(c.env).join(", "));
    throw new ApiError("not_implemented", "O login ainda não foi configurado.");
  }
  if (!AUTH_ROUTES.has(`${c.req.method} ${c.req.path}`)) {
    throw new ApiError("not_found", "Rota não encontrada.");
  }
  // O better-auth só confere a origem quando a requisição já traz algum cookie.
  if (isForeignWrite(c, auth)) {
    return c.json({ code: "INVALID_ORIGIN", message: "Invalid origin" }, 403);
  }
  return auth.handler(c.req.raw);
};
