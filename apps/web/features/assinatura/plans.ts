import type { BILLING_PLANS, BillingPlan } from "@racha/contracts";

/** O tipo obriga os valores a serem os do contrato, sem trazer o Zod para a tela. */
export const PLANS: typeof BILLING_PLANS = {
  mensal: { months: 1, amountCents: 9_700 },
  trimestral: { months: 3, amountCents: 24_700 },
};

export const PLAN_IDS = Object.keys(PLANS) as BillingPlan[];

/** "1 mês", "3 meses". */
export const planName = (plan: BillingPlan) =>
  PLANS[plan].months === 1 ? "1 mês" : `${PLANS[plan].months} meses`;

/** Quanto se paga a menos do que comprando os mesmos meses um a um. */
export const savingCents = (plan: BillingPlan) =>
  PLANS.mensal.amountCents * PLANS[plan].months - PLANS[plan].amountCents;
