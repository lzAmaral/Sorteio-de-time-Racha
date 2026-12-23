import type { ErrorResponse } from "@racha/contracts";
import { createDb, newId } from "@racha/db";
import type { Db } from "@racha/db";
import { account, session, user } from "@racha/db/schema";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src";
import { missingLoginVariables } from "../src/modules/identity/auth";
import { LOGIN_ENV, PUBLIC_URL, signIn } from "./support/login";
import { seedArena } from "./support/seed";
import type { Seed } from "./support/seed";
import { startWorker } from "./support/worker";
import type { TestWorker } from "./support/worker";

let server: TestWorker;
let db: Db;
let env: TestWorker["env"];
let owner: Seed["owner"];

const DAY = 24 * 60 * 60_000;
const EVIL = "https://golpe.example";

beforeAll(async () => {
  server = await startWorker();
  db = createDb(server.env.DB);
  env = { ...server.env, ...LOGIN_ENV };
}, 60_000);

afterAll(() => server.close());

let logged: () => string;

beforeEach(async () => {
  ({ owner } = await seedArena(db));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  logged = () => log.mock.calls.flat().map(String).join(" ");
});

afterEach(() => void vi.restoreAllMocks());

interface Call {
  method?: string;
  cookie?: string;
  origin?: string | null;
  body?: object;
}

/** Cada chamada vem de um IP, para o limite de tentativas de um teste não pegar o outro. */
let lastIp = 0;
async function call(
  path: string,
  { method = "GET", cookie, origin = PUBLIC_URL, body }: Call = {},
  ip = `10.0.0.${++lastIp}`,
) {
  const response = await app.request(
    PUBLIC_URL + path,
    {
      method,
      headers: {
        "CF-Connecting-IP": ip,
        ...(cookie && { Cookie: cookie }),
        ...(origin && { Origin: origin }),
        ...(body && { "Content-Type": "application/json" }),
      },
      body: body && JSON.stringify(body),
    },
    env,
  );
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    location: response.headers.get("location"),
    cookies: response.headers.getSetCookie(),
    body: text && response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text,
  };
}

/** Junta os `Set-Cookie` de uma resposta em um cabeçalho `Cookie`. */
const asCookie = (cookies: string[]) =>
  cookies
    .filter((cookie) => !cookie.includes("Max-Age=0"))
    .map((cookie) => cookie.split(";")[0])
    .join("; ");

const arenasAs = (cookie?: string) => call("/api/arenas", { cookie });

describe("sem configuração", () => {
  it.each(Object.keys(LOGIN_ENV))("sem %s, só o login fica fora", async (name) => {
    const partial = { ...env, [name]: undefined };
    const get = (path: string) => app.request(path, {}, partial);

    const login = await get("/api/auth/get-session");
    expect(login.status).toBe(501);
    expect(((await login.json()) as ErrorResponse).error).toEqual({
      code: "not_implemented",
      message: "O login ainda não foi configurado.",
    });
    expect(logged()).toContain(name);
    expect((await get("/api/health")).status).toBe(200);
    expect((await get("/api/public/arenas/nao-existe")).status).toBe(404);
    expect((await get("/api/arenas")).status).toBe(401);
  });

  it("recusa endereço sem HTTPS e segredo curto", () => {
    const missing = (change: object) => missingLoginVariables({ ...env, ...change });
    expect(missing({})).toEqual([]);
    expect(missing({ PUBLIC_URL: "http://localhost:8787" })).toEqual([]);
    expect(missing({ PUBLIC_URL: "http://racha.example" })).toEqual(["PUBLIC_URL"]);
    expect(missing({ PUBLIC_URL: "racha.example" })).toEqual(["PUBLIC_URL"]);
    expect(missing({ BETTER_AUTH_SECRET: "curto" })).toEqual(["BETTER_AUTH_SECRET"]);
  });
});

describe("sessão", () => {
  it("válida abre a rota do dono e, depois, dispensa o banco por 5 minutos", async () => {
    const cookie = await signIn(db, owner.id);
    const first = await arenasAs(cookie);
    expect(first.status).toBe(200);

    const [cache] = first.cookies;
    expect(cache).toMatch(/^__Secure-better-auth\.session_data=/);
    expect(cache).toContain("Max-Age=300");
    await db.delete(session).where(eq(session.userId, owner.id));
    expect((await arenasAs(`${cookie}; ${asCookie(first.cookies)}`)).status).toBe(200);
    // Só com o cookie principal, vale o que está no banco.
    expect((await arenasAs(cookie)).status).toBe(401);
  });

  it("ausente, vencida, adulterada ou de outro segredo recebe 401", async () => {
    const expired = await signIn(db, owner.id, Date.now() - 1000);
    const valid = await signIn(db, owner.id);
    const [name, value] = valid.split("=") as [string, string];
    const cases = {
      ausente: undefined,
      vencida: expired,
      "token trocado": `${name}=${newId()}${value.slice(25)}`,
      "assinatura trocada": `${name}=${value.slice(0, -8)}AAAAAAA%3D`,
      "sem assinatura": `${name}=${value.slice(0, 25)}`,
      "sem o prefixo seguro": valid.replace("__Secure-", ""),
    };
    for (const [reason, cookie] of Object.entries(cases)) {
      const { status, body } = await arenasAs(cookie);
      expect(status, reason).toBe(401);
      expect(body.error.code, reason).toBe("unauthenticated");
    }
    expect((await arenasAs(valid)).status).toBe(200);
  });

  it("vencida apaga os cookies do aparelho", async () => {
    const { cookies } = await arenasAs(await signIn(db, owner.id, Date.now() - 1000));
    expect(cookies.find((cookie) => cookie.includes("session_token="))).toContain("Max-Age=0");
  });

  it("cache adulterado não vira outra conta", async () => {
    const cookie = await signIn(db, owner.id);
    const { cookies } = await arenasAs(cookie);
    const [name, value] = asCookie(cookies).split("=") as [string, string];
    const other = (await seedArena(db)).owner;
    const cached = JSON.parse(Buffer.from(value, "base64url").toString());
    cached.session.user.id = other.id;
    const forged = Buffer.from(JSON.stringify(cached)).toString("base64url");

    const { body } = await call("/api/auth/get-session", { cookie: `${cookie}; ${name}=${forged}` });
    expect(body.user.id).toBe(owner.id);
  });

  it("renova por mais 30 dias a cada dia de uso", async () => {
    const cookie = await signIn(db, owner.id, Date.now() + 28 * DAY);
    const { cookies } = await arenasAs(cookie);
    expect(cookies.find((c) => c.includes("session_token="))).toContain(`Max-Age=${30 * 86_400}`);
    const saved = await db.select().from(session).where(eq(session.userId, owner.id)).get();
    expect(saved!.expiresAt.getTime()).toBeGreaterThan(Date.now() + 29 * DAY);
  });

  it("não vale para escrita vinda de outro site", async () => {
    const cookie = await signIn(db, owner.id);
    const publish = (origin: string | null) =>
      call(`/api/arenas/${newId()}/publish`, { method: "POST", cookie, origin });
    expect((await publish(PUBLIC_URL)).status).toBe(404);
    for (const origin of [EVIL, "null", null]) {
      expect((await publish(origin)).status, String(origin)).toBe(401);
    }
  });

  it("falha no banco é 500 no formato único, sem token no log", async () => {
    const cookie = await signIn(db, owner.id);
    const broken = { ...env, DB: { prepare: () => { throw new Error("banco fora"); } } };
    const response = await app.request(
      `${PUBLIC_URL}/api/arenas`,
      { headers: { Cookie: cookie } },
      broken,
    );
    expect(response.status).toBe(500);
    expect(((await response.json()) as ErrorResponse).error.code).toBe("internal_error");
    expect(logged()).toContain("banco fora");
    expect(logged()).not.toContain(cookie.split("=")[1]!.slice(0, 25));
  });
});

describe("entrar com Google", () => {
  const start = (body: object = {}, options: Call = {}, ip?: string) =>
    call(
      "/api/auth/sign-in/social",
      { method: "POST", body: { provider: "google", callbackURL: "/painel", ...body }, ...options },
      ip,
    );

  /** Responde no lugar do Google à troca do código. O resto segue pela rede (banco local). */
  function mockGoogle(profile: object) {
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const original = globalThis.fetch;
    const requests: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.startsWith("https://oauth2.googleapis.com/")) return original(input, init);
      requests.push(String(init?.body));
      return Response.json({
        access_token: "token-do-google",
        refresh_token: "renovacao-do-google",
        id_token: `${encode({ alg: "RS256" })}.${encode(profile)}.assinatura`,
        expires_in: 3600,
        token_type: "Bearer",
        scope: "openid email profile",
      });
    });
    return requests;
  }

  const newProfile = () => {
    const sub = newId();
    return { sub, email: `${sub}@example.com`, email_verified: true, name: "Dono Novo" };
  };

  /** Vai ao Google e volta, como o navegador. */
  async function complete(profile: object, body?: object) {
    mockGoogle(profile);
    const { body: started, cookies } = await start(body);
    const state = new URL(started.url).searchParams.get("state");
    return call(`/api/auth/callback/google?code=codigo&state=${state}`, {
      cookie: asCookie(cookies),
      origin: null,
    });
  }

  it("manda para o Google com PKCE, state e o endereço de retorno deste site", async () => {
    const { status, body, cookies } = await start();
    expect(status).toBe(200);
    const url = new URL(body.url);
    expect(url.origin).toBe("https://accounts.google.com");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: LOGIN_ENV.GOOGLE_CLIENT_ID,
      redirect_uri: `${PUBLIC_URL}/api/auth/callback/google`,
      code_challenge_method: "S256",
      state: expect.stringMatching(/.{20,}/),
    });
    expect(body.url).not.toContain(LOGIN_ENV.GOOGLE_CLIENT_SECRET);
    for (const cookie of cookies) {
      expect(cookie).toMatch(/^__Secure-.*HttpOnly; Secure; SameSite=Lax$/);
    }
  });

  it("cria a conta, abre a sessão e volta para o painel", async () => {
    const profile = newProfile();
    const { status, location, cookies } = await complete(profile);
    expect({ status, location }).toEqual({ status: 302, location: "/painel" });
    const token = cookies.find((cookie) => cookie.includes("session_token="))!;
    expect(token).toContain(`Max-Age=${30 * 86_400}`);
    expect(token).toMatch(/^__Secure-.*HttpOnly; Secure; SameSite=Lax$/);

    const { status: opened, body } = await arenasAs(asCookie(cookies));
    expect({ opened, body }).toEqual({ opened: 200, body: { arenas: [] } });

    // Nada além do necessário fica guardado.
    const saved = await db.select().from(user).where(eq(user.email, profile.email)).get();
    const where = { userId: saved!.id };
    expect(await db.select().from(account).where(eq(account.userId, where.userId)).get()).toMatchObject({
      accountId: profile.sub,
      accessToken: null,
      refreshToken: null,
      idToken: null,
    });
    expect(await db.select().from(session).where(eq(session.userId, where.userId)).get()).toMatchObject({
      ipAddress: null,
      userAgent: null,
    });
  });

  it("entrar de novo volta para a mesma conta", async () => {
    const profile = newProfile();
    await complete(profile);
    await complete(profile);
    expect(await db.select().from(account).where(eq(account.accountId, profile.sub))).toHaveLength(1);
    expect(await db.select().from(user).where(eq(user.email, profile.email))).toHaveLength(1);
  });

  it("outra conta do Google com o mesmo e-mail não herda a quadra", async () => {
    const profile = newProfile();
    await complete(profile);
    const { status, location, cookies } = await complete({ ...profile, sub: newId() });
    expect(status).toBe(302);
    expect(location).toContain("error=");
    expect(cookies.filter((cookie) => /session_token=[^;]/.test(cookie))).toEqual([]);
    const { id } = (await db.select().from(user).where(eq(user.email, profile.email)).get())!;
    expect(await db.select().from(account).where(eq(account.userId, id))).toHaveLength(1);
    expect(await db.select().from(session).where(eq(session.userId, id))).toHaveLength(1);
    // Quem é o dono continua entrando.
    expect((await complete(profile)).location).toBe("/painel");
  });

  it.each([
    ["outro site", EVIL],
    ["endereço sem protocolo", "//golpe.example"],
    ["barra invertida", "/\\golpe.example"],
    ["usuário na URL", `${PUBLIC_URL}@golpe.example`],
    ["subdomínio parecido", "https://racha.example.golpe.example"],
    ["javascript", "javascript:alert(1)"],
  ])("recusa voltar para %s", async (_case, url) => {
    for (const field of ["callbackURL", "errorCallbackURL", "newUserCallbackURL"]) {
      const { status, body } = await start({ [field]: url });
      expect(status, field).toBe(403);
      expect(body.url, field).toBeUndefined();
    }
  });

  it("recusa pedido vindo de outro site", async () => {
    expect((await start({}, { origin: EVIL })).status).toBe(403);
    expect((await start({}, { origin: EVIL, cookie: await signIn(db, owner.id) })).status).toBe(403);
  });

  it("não aceita retorno sem o state deste navegador", async () => {
    const google = mockGoogle(newProfile());
    const { body } = await start();
    const state = new URL(body.url).searchParams.get("state");
    for (const query of [`code=x&state=${state}`, "code=x&state=inventado", "code=x"]) {
      const { status, location, cookies } = await call(`/api/auth/callback/google?${query}`);
      expect(status, query).toBe(302);
      expect(location, query).toMatch(new RegExp(`^${PUBLIC_URL}/painel\\?error=state_`));
      expect(asCookie(cookies), query).not.toContain("session_token");
    }
    expect(google).toEqual([]);
  });

  it("não aceita token do Google enviado direto", async () => {
    const { status, body } = await start({ idToken: { token: "a.b.c" } });
    expect(status).toBeGreaterThanOrEqual(400);
    expect(body.url).toBeUndefined();
  });
});

it("sair encerra a sessão", async () => {
  const cookie = await signIn(db, owner.id);
  const signOut = (origin: string) =>
    call("/api/auth/sign-out", { method: "POST", cookie, origin, body: {} });
  expect((await signOut(EVIL)).status).toBe(403);
  expect((await arenasAs(cookie)).status).toBe(200);

  const { status, cookies } = await signOut(PUBLIC_URL);
  expect(status).toBe(200);
  expect(cookies.every((c) => c.includes("Max-Age=0"))).toBe(true);
  expect((await arenasAs(cookie)).status).toBe(401);
});

it("o resto do better-auth não fica exposto", async () => {
  const cookie = await signIn(db, owner.id);
  for (const route of [
    "GET /list-sessions",
    "GET /list-accounts",
    "GET /ok",
    "GET /error",
    "POST /get-access-token",
    "POST /link-social",
    "POST /update-user",
    "POST /change-email",
    "POST /delete-user",
    "POST /sign-up/email",
    "POST /sign-in/email",
    "GET /sign-in/social",
    "GET /../arenas/x",
  ]) {
    const [method, path] = route.split(" ") as [string, string];
    const body = method === "POST" ? {} : undefined;
    expect((await call(`/api/auth${path}`, { method, cookie, body })).status, route).toBe(404);
  }
});

it("o código do Worker não importa nada dos testes, onde fica a sessão sem o Google", () => {
  const src = join(import.meta.dirname, "../src");
  const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((file) =>
    file.endsWith(".ts"),
  );
  expect(files).toContain("index.ts");
  for (const file of files) {
    const text = readFileSync(join(src, file), "utf8");
    expect(text, file).not.toMatch(/["'`][./]*\/test\/|session_token/);
  }
});
