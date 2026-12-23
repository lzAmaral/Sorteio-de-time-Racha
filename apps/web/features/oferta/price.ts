import { formatCents } from "@racha/core";
import { PLANS } from "@/features/assinatura/plans";

/** Preço de um mês. Página, descrição e imagem da prévia usam este, para não divergirem. */
export const MONTHLY_PRICE = formatCents(PLANS.mensal.amountCents, { short: true });
