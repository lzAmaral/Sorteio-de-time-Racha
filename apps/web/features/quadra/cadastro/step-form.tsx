"use client";

import { useRef, useState } from "react";
import type { FieldValues, UseFormReturn } from "react-hook-form";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { GoogleButton } from "@/features/conta/sign-in";
import { isApiError, messageOf } from "@/lib/api";
import { STEPS } from "../steps";
import type { StepId } from "../steps";

/** Moldura de um passo: andamento, pergunta, campos e a ação presa embaixo. */
export function StepForm<Values extends FieldValues, Output>({
  step,
  title,
  intro,
  form,
  isEditing,
  unsaved,
  submitLabel = "Continuar",
  editLabel = "Salvar",
  onSave,
  onBack,
  children,
}: {
  step: StepId;
  title: string;
  intro?: React.ReactNode;
  form: UseFormReturn<Values, unknown, Output>;
  isEditing: boolean;
  /** Presente quando a tela mostra mudanças que ainda não foram salvas. */
  unsaved?: { onDiscard: () => void } | false;
  submitLabel?: string;
  /** Rótulo ao mudar só este item do cadastro. */
  editLabel?: string;
  onSave: (values: Output) => Promise<void>;
  onBack?: () => void;
  children: React.ReactNode;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [failure, setFailure] = useState<unknown>();
  const [signInProblem, setSignInProblem] = useState<string>();
  const { isSubmitting } = form.formState;
  const signedOut = isApiError(failure, "unauthenticated");

  const submit = form.handleSubmit(
    async (values) => {
      setFailure(undefined);
      try {
        await onSave(values);
      } catch (error) {
        setFailure(error);
      }
    },
    () => {
      setFailure(undefined);
      // Espera o erro aparecer na tela para levar a pessoa até ele.
      requestAnimationFrame(() => {
        const field = formRef.current?.querySelector<HTMLElement>(
          "[aria-invalid=true], [data-slot=field-error]",
        );
        field?.scrollIntoView({ block: "center" });
        field?.focus({ preventScroll: true });
      });
    },
  );

  return (
    <form ref={formRef} noValidate onSubmit={submit} className="flex flex-1 flex-col">
      <main className="flex-1 pb-8">
        {isEditing ? <div className="h-6" /> : <Progress step={step} />}
        <h1 className="type-display">{title}</h1>
        {intro && <p className="mt-1">{intro}</p>}
        {unsaved && (
          <Alert className="mt-4" title="Estas mudanças ainda não foram salvas">
            <Button type="button" variant="link" className="my-0" onClick={unsaved.onDiscard}>
              Descartar
            </Button>
          </Alert>
        )}
        <div className="mt-6">{children}</div>
      </main>

      <ActionBar className="flex-wrap">
        {failure !== undefined && (
          <Alert
            variant="destructive"
            title={signedOut ? "Você saiu da conta" : "Não deu para salvar"}
          >
            {signedOut ? (signInProblem ?? "Entre de novo para continuar.") : messageOf(failure)} O que
            você preencheu está guardado neste celular.
          </Alert>
        )}
        {onBack && (
          <Button type="button" size="lg" variant="outline" onClick={onBack}>
            Voltar
          </Button>
        )}
        <div className="flex-1">
          {signedOut ? (
            <GoogleButton onError={setSignInProblem} />
          ) : (
            <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
              {isSubmitting ? "Salvando…" : isEditing ? editLabel : submitLabel}
            </Button>
          )}
        </div>
      </ActionBar>
    </form>
  );
}

function Progress({ step }: { step: StepId }) {
  const current = STEPS.indexOf(step) + 1;
  return (
    <div className="pt-4 pb-6">
      <p className="text-muted-foreground">
        <span className="sr-only">Passo </span>
        {current} de {STEPS.length}
      </p>
      <div aria-hidden="true" className="mt-2 flex gap-1">
        {STEPS.map((id, i) => (
          <div key={id} className={`h-1.5 flex-1 rounded-full ${i < current ? "bg-selected" : "bg-muted"}`} />
        ))}
      </div>
    </div>
  );
}
