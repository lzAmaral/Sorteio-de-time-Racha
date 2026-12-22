import type { Arena } from "@racha/contracts";

/** "+5581998765432" → "(81) 99876-5432". O que não for telefone brasileiro volta igual. */
export function formatPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  const match = /^(\d{2})(\d{4,5})(\d{4})$/.exec(digits);
  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : phone;
}

/** Endereço da página da quadra, no site em que a pessoa está. */
export const arenaUrl = (slug: string) => `${window.location.origin}/q/${slug}`;

/** O endereço sem o "https://", para mostrar na tela. */
export const shortUrl = (url: string) => url.replace(/^https?:\/\//, "");

export const PIX_KEY_LABEL: Record<NonNullable<Arena["pix"]>["keyType"], string> = {
  cpf: "CPF",
  cnpj: "CNPJ",
  telefone: "Celular",
  email: "E-mail",
  aleatoria: "Chave aleatória",
};

/** "1 hora", "30 minutos", "1h30", "2 dias". */
export function formatMinutes(minutes: number): string {
  const plural = (amount: number, unit: string) => `${amount} ${unit}${amount === 1 ? "" : "s"}`;
  if (minutes < 60) return plural(minutes, "minuto");
  if (minutes % 60 !== 0) return `${Math.floor(minutes / 60)}h${minutes % 60}`;
  const hours = minutes / 60;
  return hours >= 48 && hours % 24 === 0 ? plural(hours / 24, "dia") : plural(hours, "hora");
}
