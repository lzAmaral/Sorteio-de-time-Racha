import * as z from "zod";
import { byId, cents, id, instant, requestId } from "./common";
import { endpoint } from "./endpoint";

/** Planos e preços (ADR-0007). O cliente escolhe o plano; o valor é sempre este. */
export const BILLING_PLANS = {
  mensal: { months: 1, amountCents: 9_700 },
  trimestral: { months: 3, amountCents: 24_700 },
} as const;

export const billingPlan = z.enum(
  Object.keys(BILLING_PLANS) as [keyof typeof BILLING_PLANS],
);

export const purchaseInput = z.strictObject({ requestId, arenaId: id, plan: billingPlan });

export const purchase = z.strictObject({
  id,
  arenaId: id,
  plan: billingPlan,
  amountCents: cents,
  status: z.enum(["pendente", "paga", "expirada", "cancelada", "reembolsada"]),
  /** Pix copia e cola. A tela desenha o QR Code. */
  pixCode: z.string().nullable(),
  expiresAt: instant.nullable(),
  paidAt: instant.nullable(),
  /** Fim do período pago da quadra, já somada esta compra se estiver paga. */
  paidUntil: instant.nullable(),
});

/**
 * O dono é conferido pelo `arenaId` do corpo. Erros próprios: `payment_provider_error`,
 * `too_many_pending`.
 */
export const createPurchase = endpoint({
  method: "POST",
  path: "/api/billing/purchases",
  access: { ownerOf: "arena" },
  body: purchaseInput,
  response: purchase,
  status: 201,
});

/** A tela consulta de tempos em tempos enquanto estiver `pendente`. */
export const getPurchase = endpoint({
  method: "GET",
  path: "/api/billing/purchases/:id",
  access: { ownerOf: "purchase" },
  params: byId,
  response: purchase,
});

/**
 * Corpo do webhook da AbacatePay (API v2), só com o que usamos. Não é estrito: ela pode
 * acrescentar campos, e os que ignoramos trazem dado pessoal de quem pagou.
 */
export const webhookBody = z.object({
  /** ID da entrega: não muda quando ela tenta de novo. */
  id: z.string().min(1).max(100),
  event: z.string().min(1).max(60),
  devMode: z.boolean(),
  data: z.object({
    transparent: z
      .object({
        id: z.string().min(1).max(100),
        /** `purchases.id`, enviado na criação da cobrança. */
        externalId: z.string().max(100).nullish(),
        status: z.string().max(40),
        amount: z.int(),
      })
      .optional(),
  }),
});

/**
 * Sem `body` de propósito: a rota confere segredo e assinatura sobre o corpo bruto e só
 * depois aplica `webhookBody`. Não registre a URL: o segredo também vem na query.
 */
export const receiveWebhook = endpoint({
  method: "POST",
  path: "/api/billing/webhook",
  access: "signed",
  response: z.strictObject({ received: z.literal(true) }),
});

export type BillingPlan = z.output<typeof billingPlan>;
export type PurchaseInput = z.input<typeof purchaseInput>;
export type Purchase = z.output<typeof purchase>;
export type WebhookBody = z.output<typeof webhookBody>;
