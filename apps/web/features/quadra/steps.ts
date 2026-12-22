import type { Arena } from "@racha/contracts";
import { unpricedOpeningHours } from "@racha/core";

/**
 * Os passos do cadastro, na ordem. `mensalistas` vem depois de `precos` porque precisa das
 * quadras e dos preços já salvos.
 */
export const STEPS = ["quadra", "horarios", "precos", "mensalistas", "pix", "regras"] as const;

export type StepId = (typeof STEPS)[number];

export const STEP_NAME: Record<StepId, string> = {
  quadra: "Sua quadra",
  horarios: "Quadras e horários",
  precos: "Preço",
  mensalistas: "Horários fixos",
  pix: "Pix do aluguel",
  regras: "Regras",
};

export const isStep = (value: string | null): value is StepId =>
  STEPS.includes(value as StepId);

/** Passos que ainda impedem de publicar. Quem decide é a API; isto só leva a pessoa até lá. */
export function pendingSteps({ courts, pix }: Arena): StepId[] {
  const isOpen = courts.length > 0 && courts.every((court) => court.openingHours.length > 0);
  const isPriced =
    isOpen &&
    courts.every(
      (court) => unpricedOpeningHours(court.openingHours, court.priceRules).length === 0,
    );
  const done: Partial<Record<StepId, boolean>> = {
    horarios: isOpen,
    precos: isPriced,
    pix: pix !== null,
  };
  return STEPS.filter((step) => done[step] === false);
}
