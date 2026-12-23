import { bookingBlocks, checkPhone } from "@racha/core";
import type { Weekday } from "@racha/core";
import * as z from "zod";

/*
 * Formatos que valem para todas as rotas:
 *
 * - Instante: inteiro em milissegundos UTC (`Date.now()`), o mesmo formato do core e do
 *   banco. É o único formato de data e hora. Para mostrar, use `utcToLocal`.
 * - Dia do calendário ("AAAA-MM-DD") e hora do relógio da quadra ("HH:MM") aparecem só
 *   onde não há instante: escolher um dia, definir o funcionamento, criar horário fixo.
 * - Dinheiro: inteiro em centavos, em campo terminado em `Cents`.
 * - Campo vazio em resposta é `null`, nunca ausente.
 * - Objeto é estrito: campo desconhecido é erro, tanto na entrada quanto na saída.
 */

/** 2100: pega quem manda segundos multiplicados errado ou número sem sentido. */
const LAST_INSTANT = 4_102_444_800_000;
export const instant = z.int().min(0).max(LAST_INSTANT);

/** Dia no calendário da quadra, "AAAA-MM-DD". */
export const localDate = z.iso.date();

/** Dia que o dono escolhe para gravar ou consultar. Fora deste século, passa de `instant`. */
export const plannedDate = localDate.refine(
  (date) => date >= "2000-01-01" && date <= "2099-12-31",
  { error: "Confira o ano da data" },
);

/** Hora no relógio da quadra, "HH:MM". Só a forma; a grade de 30 minutos é do core. */
export const localTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, {
  error: "Hora inválida: use HH:MM, de 00:00 a 23:59",
});

export const weekday = z.literal([0, 1, 2, 3, 4, 5, 6] satisfies Weekday[]);

/** Teto de R$ 100 mil: valor maior é erro de digitação. */
export const cents = z.int().min(0).max(10_000_000);

/** ID interno, token público ou `txid`: 25 letras minúsculas e números, aleatórios. */
export const id = z.string().regex(/^[0-9a-z]{25}$/);
export const token = id;

/**
 * Chave de idempotência: `crypto.randomUUID()` no aparelho, uma por intenção. Repetir o
 * envio com a mesma chave devolve o que já foi criado, sem duplicar. Todo POST que cria
 * algo leva uma, menos a lista de presença, que é única por reserva.
 */
export const requestId = z.uuid();

/**
 * Caracteres que não aparecem na tela: marca de direção, espaço de largura zero, preenchimento.
 * Servem para esconder ou inverter um texto, mas também vêm junto de nome colado do WhatsApp:
 * por isso saem em silêncio, em vez de virar erro. O U+200D fica quando junta emojis (👨‍👩‍👧).
 */
const INVISIBLE =
  /(?!\u200D)\p{Cf}|\u200D(?!\p{Extended_Pictographic})|[\u115F\u1160\u2800\u3164\uFFA0]/gu;

/** Texto de uma linha, sem espaço nas pontas, caractere invisível nem de controle. */
export const text = (max: number) =>
  z
    .string()
    .overwrite((value) => value.replace(INVISIBLE, ""))
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\p{Cc}\p{Zl}\p{Zp}]*$/u, { error: "Use texto simples, em uma linha" });

/**
 * Nome escrito por quem não tem conta. Aparece para outras pessoas, na agenda, na lista e em
 * mensagem de WhatsApp, então precisa ter letra e não pode ser um link.
 */
export const personName = (max: number) =>
  text(max)
    .regex(/\p{L}/u, { error: "Escreva o nome com letras" })
    .refine((name) => !/:\/\/|www\./i.test(name), { error: "Escreva só o nome, sem link" });

/** Texto que aceita quebra de linha. */
export const multilineText = (max: number) => z.string().trim().min(1).max(max);

/** Telefone brasileiro com DDD, digitado de qualquer jeito. Sai como "+55…". */
export const phone = z
  .string()
  .max(30)
  .transform((raw, context) => {
    const checked = checkPhone(raw);
    if (checked.ok) return checked.phone;
    context.addIssue({ code: "custom", message: checked.message });
    return z.NEVER;
  });

/** Telefone como sai nas respostas. */
export const storedPhone = z.string().regex(/^\+55\d{10,11}$/);

export const slug = z
  .string()
  .min(3)
  .max(40)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    error: "Use letras minúsculas sem acento, números e hífen",
  });

/** Duração na grade da agenda. As regras (múltiplo de 30, até 24h) são do core. */
export const durationMinutes = z
  .int()
  .refine((minutes) => fits(() => bookingBlocks(0, minutes)), {
    error: "A duração deve ser múltipla de 30 minutos, até 24 horas",
  });

/** Início de reserva: instante em hora cheia ou meia hora. O fim, até 24h depois, também cabe. */
export const blockStart = instant.max(LAST_INSTANT - 24 * 60 * 60_000).refine((at) => fits(() => bookingBlocks(at, 30)), {
  error: "O horário deve ser em hora cheia ou meia hora",
});

/** Recusa alteração vazia, que quase sempre é erro de quem chamou. */
export const notEmpty = [
  (patch: object) => Object.keys(patch).length > 0,
  { error: "Informe ao menos um campo para alterar" },
] as const;

/** Quantos dias o período cobre, contando os dois; negativo ou zero se estiver invertido. */
export const daysBetween = (from: string, until: string) =>
  (Date.parse(until) - Date.parse(from)) / 86_400_000 + 1;

/** Parâmetros das rotas com `:id`, `:token` e `:slug`. */
export const byId = z.strictObject({ id });
export const byToken = z.strictObject({ token });
export const bySlug = z.strictObject({ slug });

function fits(validate: () => void): boolean {
  try {
    validate();
    return true;
  } catch {
    return false;
  }
}
