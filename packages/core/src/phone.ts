/** Resultado discriminado de `checkPhone`, para validar sem try/catch. */
export type PhoneCheck = { ok: true; phone: string } | { ok: false; message: string };

const EXAMPLE = "Exemplo: (81) 99876-5432";

/**
 * Celular ou fixo brasileiro com DDD, digitado ou preenchido de qualquer jeito: com ou sem
 * "+55", com o zero antes do DDD, com pontuação. Sai como "+55…". Fixo vale porque muita
 * quadra usa WhatsApp Business no número do balcão.
 *
 * A mensagem diz o que falta e nunca repete o que foi digitado.
 */
export function checkPhone(raw: string): PhoneCheck {
  const digits = raw.replace(/\D/g, "");
  const local = /^(?:55)?0?([1-9]{2}(?:9\d{8}|[2-5]\d{7}))$/.exec(digits)?.[1];
  return local ? { ok: true, phone: `+55${local}` } : { ok: false, message: problemWith(digits) };
}

function problemWith(digits: string): string {
  if (digits === "") return "Informe o telefone com DDD";
  // Número inteiro, sem os dois primeiros: "99876-5432" ou "3333-4444".
  if (/^(?:9\d{8}|[2-9]\d{7})$/.test(digits)) return `Falta o DDD. ${EXAMPLE}`;
  if (digits.length < 10) return `Faltam números. ${EXAMPLE}`;
  if (/^[1-9]{2}[6-9]\d{7}$/.test(digits)) return `Celular tem 9 números depois do DDD. ${EXAMPLE}`;
  return `Confira o DDD e o número. ${EXAMPLE}`;
}

/**
 * Abre o WhatsApp na conversa com `phone` ("+55…"), com a mensagem pronta. Sem número, ele
 * pergunta para quem mandar.
 */
export function whatsAppChatUrl(phone: string | null, text?: string): string {
  const search = text ? `?text=${encodeURIComponent(text)}` : "";
  return `https://wa.me/${(phone ?? "").replace(/\D/g, "")}${search}`;
}
