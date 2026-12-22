import { ERROR_STATUS } from "@racha/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O cliente da API usado pelas telas é testado aqui, ao lado da API que ele chama. O arquivo
 * roda sem `require`: se um import do contrato virasse código (e levasse o Zod para a página
 * pública), tudo aqui falharia.
 */
const source = ts.transpileModule(
  readFileSync(join(import.meta.dirname, "../../web/lib/api.ts"), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

type Send = (route: string, options?: object) => Promise<unknown>;

const fetch = vi.fn<(path: string, init: RequestInit) => Promise<Response>>();
let api: Send;

beforeEach(() => {
  vi.useFakeTimers();
  fetch.mockReset();
  const exports = {} as { api: Send };
  runInNewContext(source, {
    exports,
    fetch,
    AbortController,
    URLSearchParams,
    encodeURIComponent,
    setTimeout,
    clearTimeout,
  });
  ({ api } = exports);
});

afterEach(() => void vi.useRealTimers());

const reply = (status: number, body: unknown) =>
  fetch.mockImplementation(
    async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
  );

/** Responde só quando a requisição é cancelada, como uma rede parada. */
const hang = () =>
  fetch.mockImplementation(
    (_path, { signal }) =>
      new Promise((_resolve, reject) => {
        signal!.addEventListener("abort", () => reject(signal!.reason as Error));
      }),
  );

describe("envio", () => {
  it("monta o caminho, a consulta e o corpo", async () => {
    reply(200, { ok: true });
    await api("GET /api/public/arenas/:slug/availability", {
      params: { slug: "arena-do-ze" },
      query: { date: "2026-12-23", durationMinutes: 90 },
    });
    expect(fetch.mock.calls[0]![0]).toBe(
      "/api/public/arenas/arena-do-ze/availability?date=2026-12-23&durationMinutes=90",
    );
    expect(fetch.mock.calls[0]![1]).not.toHaveProperty("body");

    await api("PATCH /api/arenas/:id", { params: { id: "a/b" }, body: { name: "Zé" } });
    const [path, init] = fetch.mock.calls[1]!;
    expect(path).toBe("/api/arenas/a%2Fb");
    expect(init).toMatchObject({
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: '{"name":"Zé"}',
    });
  });

  it("devolve a resposta", async () => {
    reply(201, { id: "1" });
    expect(await api("POST /api/arenas", { body: {} })).toEqual({ id: "1" });
  });
});

describe("falha", () => {
  it("traz o código e a mensagem da API", async () => {
    reply(ERROR_STATUS.slot_taken, { error: { code: "slot_taken", message: "Escolha outro." } });
    await expect(api("GET /api/arenas")).rejects.toMatchObject({
      name: "ApiError",
      code: "slot_taken",
      message: "Escolha outro.",
    });
  });

  it("separa o campo da mensagem, para a tela não mostrar nome do código", async () => {
    reply(400, {
      error: { code: "invalid_input", message: "openingHours.0.start: Hora inválida: use HH:MM" },
    });
    await expect(api("GET /api/arenas")).rejects.toMatchObject({
      code: "invalid_input",
      field: "openingHours.0.start",
      message: "Hora inválida: use HH:MM",
    });
  });

  it.each([
    ["erro em inglês do better-auth", 500, { code: "FAILED", message: "Failed" }, "unexpected"],
    ["limite fora do nosso formato", 429, { message: "Too many requests" }, "rate_limited"],
    ["página de login do Wi-Fi", 200, "<html>Entre no Wi-Fi</html>", "unexpected"],
    ["erro sem corpo", 502, "", "unexpected"],
    ["corpo nulo", 500, null, "unexpected"],
  ])("%s vira mensagem em português", async (_case, status, body, code) => {
    reply(status, body);
    const error = await api("GET /api/arenas").catch((error: Error) => error);
    expect(error).toMatchObject({ code });
    expect((error as Error).message).toMatch(/tente de novo/i);
  });

  it("sem internet, avisa sem jargão", async () => {
    fetch.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(api("GET /api/arenas")).rejects.toMatchObject({
      code: "offline",
      message: "Sem internet. Confira a conexão e tente de novo.",
    });
  });

  it("desiste da rede parada depois de 15 segundos", async () => {
    hang();
    const result = api("GET /api/arenas").catch((error: Error) => error);
    await vi.advanceTimersByTimeAsync(14_000);
    expect(fetch.mock.calls[0]![1].signal!.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await result).toMatchObject({ code: "timeout" });
  });

  it("cancelar por fora não vira mensagem de erro", async () => {
    hang();
    const controller = new AbortController();
    const result = api("GET /api/arenas", { signal: controller.signal }).catch(
      (error: Error) => error,
    );
    controller.abort();
    expect(await result).toMatchObject({ name: "AbortError" });
  });
});
