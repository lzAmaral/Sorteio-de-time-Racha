import { describe, expect, it } from "vitest";
import { checkPhone, whatsAppChatUrl } from "../src";

describe("checkPhone", () => {
  it.each([
    ["81998765432", "+5581998765432"],
    ["(81) 99876-5432", "+5581998765432"],
    // Preenchimento automático do celular.
    ["+55 81 99876-5432", "+5581998765432"],
    ["5581998765432", "+5581998765432"],
    // Zero antes do DDD, como se discava.
    ["081 99876-5432", "+5581998765432"],
    ["(11) 3333-4444", "+551133334444"],
    // 55 também é DDD, em Santa Maria (RS).
    ["55 99876-5432", "+5555998765432"],
    ["+55 55 99876-5432", "+5555998765432"],
  ])("aceita %s", (raw, phone) => {
    expect(checkPhone(raw)).toEqual({ ok: true, phone });
  });

  it.each([
    ["", /^Informe/],
    ["não tenho", /^Informe/],
    ["99876-5432", /^Falta o DDD/],
    ["3333-4444", /^Falta o DDD/],
    ["8199876", /^Faltam números/],
    ["(81) 9987", /^Faltam números/],
    ["(81) 9876-5432", /^Celular tem 9 números/],
    ["(01) 99876-5432", /^Confira/],
    ["(81) 99876-54321", /^Confira/],
    ["+1 415 555 2671", /^Confira/],
  ])("diz como corrigir %j", (raw, message) => {
    const check = checkPhone(raw);
    expect(check.ok || check.message).toMatch(message);
  });

  it("não repete o que foi digitado", () => {
    const check = checkPhone("(81) 91234-567");
    expect(check.ok || check.message).not.toContain("1234");
  });
});

it("abre a conversa do WhatsApp com a mensagem pronta", () => {
  expect(whatsAppChatUrl("+5581998765432", "Quadra 1 & 2")).toBe(
    "https://wa.me/5581998765432?text=Quadra%201%20%26%202",
  );
  expect(whatsAppChatUrl("+5581998765432")).toBe("https://wa.me/5581998765432");
  expect(whatsAppChatUrl(null, "Oi")).toBe("https://wa.me/?text=Oi");
});
