import type { Db } from "@racha/db";
import { newId } from "@racha/db";
import { session } from "@racha/db/schema";
import { sessionCookie } from "./session";

const DAY = 24 * 60 * 60_000;

export const PUBLIC_URL = "https://racha.example";

/** Variáveis de mentira, no formato das de produção. */
export const LOGIN_ENV = {
  PUBLIC_URL,
  BETTER_AUTH_SECRET: "segredo-so-dos-testes-0123456789abcdefghij",
  GOOGLE_CLIENT_ID: "cliente-de-teste",
  GOOGLE_CLIENT_SECRET: "segredo-do-cliente-de-teste",
};

/** Grava uma sessão para a conta e devolve o cabeçalho `Cookie` dela. */
export async function signIn(db: Db, userId: string, expiresAt = Date.now() + 30 * DAY) {
  const token = newId();
  await db.insert(session).values({
    id: newId(),
    token,
    userId,
    expiresAt: new Date(expiresAt),
    updatedAt: new Date(),
  });
  return sessionCookie(token, LOGIN_ENV.BETTER_AUTH_SECRET, PUBLIC_URL);
}
