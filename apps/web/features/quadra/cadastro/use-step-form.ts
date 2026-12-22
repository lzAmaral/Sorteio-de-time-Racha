import { zodResolver } from "@hookform/resolvers/zod";
import type { Arena } from "@racha/contracts";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import type { DefaultValues, FieldValues } from "react-hook-form";
import type * as z from "zod";
import { readStep, saveStep, clearStep } from "../drafts";
import type { StepId } from "../steps";

/** O que todo passo recebe. */
export interface StepProps {
  accountId: string;
  /** Nula só no primeiro passo, antes de ser criada. */
  arena: Arena | null;
  /** Guarda o que a API devolveu, para as outras telas. */
  setArena: (arena: Arena) => void;
  /** Editando um item do cadastro, e não seguindo os passos. */
  isEditing: boolean;
  /** Chamado depois de gravar. */
  onDone: () => void;
  onBack?: () => void;
}

type Messages = Record<string, string>;

/**
 * Formulário de um passo. Cada mudança vai para o rascunho deste aparelho, e o rascunho tem
 * preferência sobre o que está salvo, porque é mais novo.
 */
export function useStepForm<Values extends FieldValues, Output>({
  accountId,
  step,
  saved,
  schema,
  messages = {},
  reconcile = (draft) => draft,
}: {
  accountId: string;
  step: StepId;
  /** Valores do servidor, ou os sugeridos. */
  saved: Values;
  schema: z.ZodType<Output, Values>;
  /** Mensagem por campo, para o que o contrato só recusa em inglês. */
  messages?: Messages;
  /** Ajusta o rascunho ao que existe hoje no servidor. */
  reconcile?: (draft: Values) => Values;
}) {
  const [draft] = useState(() => readStep<Values>(accountId, step));
  const form = useForm<Values, unknown, Output>({
    defaultValues: (draft ? reconcile(draft) : saved) as DefaultValues<Values>,
    resolver: zodResolver(schema, {
      error: ({ path = [] }) => messages[path.filter((key) => typeof key === "string").join(".")],
    }),
    // O foco no erro é do `StepForm`: aqui há campo que o React Hook Form não conhece.
    shouldFocusError: false,
  });
  const [isRestored, setRestored] = useState(draft !== undefined);

  useEffect(() => {
    const subscription = form.watch((values) => saveStep(accountId, step, values));
    return () => subscription.unsubscribe();
  }, [form, accountId, step]);

  return {
    form,
    /** O que está na tela veio do rascunho, e não do servidor. */
    isRestored,
    discard: () => {
      form.reset(saved);
      clearStep(accountId, step);
      setRestored(false);
    },
    /** Chame depois de gravar: o servidor passa a ter tudo. */
    finish: () => clearStep(accountId, step),
  };
}
