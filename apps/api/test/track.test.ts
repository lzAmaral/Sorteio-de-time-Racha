import { usageEventInput } from "@racha/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

/**
 * O envio de métricas da web é testado aqui, ao lado da rota que o recebe. O arquivo roda
 * sem `require`: se um import do contrato virasse código (e levasse o Zod para a página),
 * tudo aqui falharia.
 */
const source = ts.transpileModule(
  readFileSync(join(import.meta.dirname, "../../web/lib/track.ts"), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

const PAGE = "https://vaiterracha.test/quadras";

/** Abre a página em um navegador de mentira. `entry` é o endereço em que a visita começou. */
function open({ entry = PAGE, referrer = "", browser = {} } = {}) {
  const fetch = vi.fn(async (_path: string, _init: RequestInit) => new Response());
  const exports = {} as { track: (name: string) => void };
  runInNewContext(source, {
    exports,
    URL,
    crypto,
    fetch,
    document: { referrer },
    location: { href: PAGE },
    performance: { getEntriesByType: () => [{ name: entry }] },
    ...browser,
  });
  return { track: exports.track, fetch };
}

const bodyOf = ({ fetch }: ReturnType<typeof open>) =>
  JSON.parse(String(fetch.mock.calls[0]![1].body)) as Record<string, unknown>;

function originOf(visit: Parameters<typeof open>[0]) {
  const page = open(visit);
  page.track("oferta_vista");
  return bodyOf(page).origin;
}

describe("envio", () => {
  it("manda só o que o contrato aceita, sem conta nem endereço da página", () => {
    const page = open({
      entry: `${PAGE}?utm_source=Maria+11912345678&nome=Maria`,
      referrer: "https://exemplo.test/reserva/token-secreto?telefone=11912345678",
    });
    page.track("oferta_vista");

    const [path, init] = page.fetch.mock.calls[0]!;
    expect(path).toBe("/api/events");
    expect(init).toMatchObject({
      method: "POST",
      keepalive: true,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    expect(usageEventInput.parse(bodyOf(page))).toEqual({
      requestId: expect.any(String),
      name: "oferta_vista",
      origin: "outro",
    });
  });

  it("conta uma vez por visita, mesmo se a tela chamar de novo", () => {
    const page = open();
    page.track("oferta_vista");
    page.track("oferta_vista");
    expect(page.fetch).toHaveBeenCalledOnce();
  });

  it.each([
    ["sem rede", { fetch: () => Promise.reject(new TypeError("Failed to fetch")) }],
    ["fetch bloqueado", { fetch: () => { throw new Error("bloqueado"); } }],
    ["navegador sem randomUUID", { crypto: {} }],
    ["fora do navegador (build)", { document: undefined, performance: undefined }],
  ])("não lança nem deixa erro solto: %s", async (_case, browser) => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    expect(() => open({ browser }).track("oferta_vista")).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 10));
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
});

describe("origem da visita", () => {
  it.each([
    ["whatsapp", "whatsapp"],
    ["WhatsApp", "whatsapp"],
    ["instagram", "instagram"],
    ["ig", "instagram"],
    ["google", "google"],
    ["indicacao", "indicacao"],
    ["panfleto", "outro"],
  ])("utm_source=%s conta como %s", (utm, origin) => {
    expect(originOf({ entry: `${PAGE}?utm_source=${utm}` })).toBe(origin);
  });

  it.each([
    ["https://web.whatsapp.com/", "whatsapp"],
    ["https://wa.me/", "whatsapp"],
    ["android-app://com.whatsapp/", "whatsapp"],
    ["android-app://com.whatsapp.w4b/", "whatsapp"],
    ["https://l.instagram.com/", "instagram"],
    ["android-app://com.instagram.android/", "instagram"],
    ["https://www.google.com.br/", "google"],
    ["android-app://com.google.android.googlequicksearchbox/", "google"],
    ["https://mail.google.com/", "outro"],
    ["https://naoinstagram.com/", "outro"],
    ["https://exemplo.test/?q=whatsapp", "outro"],
    [PAGE, "outro"],
    ["", "direto"],
  ])("visita vinda de %j conta como %s", (referrer, origin) => {
    expect(originOf({ referrer })).toBe(origin);
  });

  it("a marca do link vale mais que o site de onde veio", () => {
    expect(
      originOf({ entry: `${PAGE}?utm_source=indicacao`, referrer: "https://l.instagram.com/" }),
    ).toBe("indicacao");
  });

  it("sem o registro da navegação, usa o endereço atual", () => {
    const browser = {
      location: { href: `${PAGE}?utm_source=ig` },
      performance: { getEntriesByType: () => [] },
    };
    expect(originOf({ browser })).toBe("instagram");
  });
});
