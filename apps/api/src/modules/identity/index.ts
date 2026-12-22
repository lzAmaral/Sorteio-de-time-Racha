import type { Handler } from "hono";
import type { AppEnv } from "../../env";
import { notImplemented } from "../../route";
import type { CurrentAccount } from "../../middleware/auth";

/**
 * Conta de quem está chamando. Enquanto não há login (T05), ninguém está em uma conta, e
 * toda rota de dono responde 401. A T05 troca isto pela sessão do better-auth.
 */
export const getCurrentAccount: CurrentAccount = async () => null;

/** `/api/auth/*`. A T05 entrega a requisição ao better-auth. */
export const handleAuth: Handler<AppEnv> = notImplemented;
