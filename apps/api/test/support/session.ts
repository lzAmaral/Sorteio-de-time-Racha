/**
 * Entra na conta sem o Google, para os testes e para usar o painel na sua máquina:
 *
 *   node apps/api/test/support/session.ts
 *
 * Não tem como existir em produção: o Worker é montado a partir de `src/index.ts`, que não
 * importa nada de `test/` (há um teste disso), e o comando só abre o banco local. Um cookie
 * feito aqui também não vale lá: faltam a sessão no banco e o segredo de produção.
 */
import { createHmac, randomUUID } from "node:crypto";
import { join } from "node:path";
import type { Bindings } from "../../src/env";

/** Cookie da sessão, assinado como o better-auth assina. */
export function sessionCookie(token: string, secret: string, publicUrl: string): string {
  const signature = createHmac("sha256", secret).update(token).digest("base64");
  const prefix = publicUrl.startsWith("https:") ? "__Secure-" : "";
  return `${prefix}better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
}

async function main() {
  const { getPlatformProxy } = await import("wrangler");
  const root = join(import.meta.dirname, "../..");
  const { env, dispose } = await getPlatformProxy<Bindings>({
    configPath: join(root, "wrangler.jsonc"),
    persist: { path: join(root, ".wrangler/state/v3") },
    remoteBindings: false,
  });
  try {
    const { BETTER_AUTH_SECRET: secret, PUBLIC_URL: publicUrl } = env;
    if (!secret || !publicUrl) {
      throw new Error("Copie apps/api/.dev.vars.example para apps/api/.dev.vars e preencha.");
    }
    const token = randomUUID();
    const inThirtyDays = Date.now() + 30 * 24 * 60 * 60_000;
    await env.DB.batch([
      env.DB.prepare(
        "INSERT OR IGNORE INTO user (id, name, email) VALUES ('dono-local', 'Dono Local', 'dono@example.com')",
      ),
      env.DB.prepare(
        "INSERT INTO session (id, token, user_id, expires_at) VALUES (?, ?, 'dono-local', ?)",
      ).bind(randomUUID(), token, inThirtyDays),
    ]);
    const cookie = sessionCookie(token, secret, publicUrl);
    console.log(`No console do navegador, em ${publicUrl}:\n\n  document.cookie = "${cookie}; path=/"\n`);
    console.log(`No curl (escrita exige a origem):\n\n  -H "Cookie: ${cookie}" -H "Origin: ${publicUrl}"\n`);
  } finally {
    await dispose();
  }
}

// Só ao rodar o comando; nos testes, este arquivo é importado.
if (process.argv[1] === import.meta.filename) {
  try {
    await main();
  } catch (error) {
    const { message } = error as Error;
    console.error(
      message.includes("no such table")
        ? "O banco local ainda não existe. Rode `npm run dev:api` uma vez."
        : message,
    );
    process.exitCode = 1;
  }
}
