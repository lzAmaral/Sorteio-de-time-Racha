"use client";

import { pixInput } from "@racha/contracts";
import { checkPixKey } from "@racha/core";
import { useWatch } from "react-hook-form";
import * as z from "zod";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Option, OptionGroup } from "@/components/ui/option";
import { formatPhone, PIX_KEY_LABEL } from "../format";
import { patchArena } from "../save";
import { StepForm } from "./step-form";
import { useStepForm } from "./use-step-form";
import type { StepProps } from "./use-step-form";

type Values = z.input<typeof pixInput>;

/** O contrato só confere a chave depois do nome; aqui os dois erros aparecem de uma vez. */
const schema = z.custom<Values>().transform((values, context) => {
  const result = pixInput.safeParse(values);
  if (result.success) return result.data;
  const issue = (path: keyof Values, message: string) =>
    context.addIssue({ code: "custom", path: [path], message });

  const key = checkPixKey(values.key, values.keyType);
  if (!key.ok) issue("key", key.message);
  if (!pixInput.in.shape.receiverName.safeParse(values.receiverName).success) {
    issue("receiverName", "Escreva o nome de quem recebe.");
  }
  return z.NEVER;
});

export function PixStep({ accountId, arena, setArena, isEditing, onDone, onBack }: StepProps) {
  const pix = arena!.pix;
  const { form, isRestored, discard, finish } = useStepForm<Values, z.output<typeof pixInput>>({
    accountId,
    step: "pix",
    schema,
    saved: {
      key: pix?.keyType === "telefone" ? formatPhone(pix.key) : (pix?.key ?? ""),
      keyType: pix?.keyType,
      receiverName: pix?.receiverName ?? "",
    },
  });
  const { control, register, setValue, formState } = form;
  const { errors, isSubmitted } = formState;
  const [key, keyType] = useWatch({ control, name: ["key", "keyType"] });

  const detected = checkPixKey(key);
  const isAmbiguous = !detected.ok && detected.code === "chave-ambigua";
  const checked = checkPixKey(key, keyType);
  const whatsapp = formatPhone(arena!.whatsapp);
  const canUseWhatsapp = key === "" && checkPixKey(arena!.whatsapp, "telefone").ok;

  return (
    <StepForm
      step="pix"
      title="Onde você recebe o aluguel?"
      intro="O cliente paga direto na sua conta. O dinheiro não passa pelo VaiTerRacha."
      form={form}
      isEditing={isEditing}
      unsaved={pix !== null && isRestored && { onDiscard: discard }}
      onBack={onBack}
      onSave={async (values) => {
        setArena(await patchArena(arena!, { pix: values }));
        finish();
        onDone();
      }}
    >
      <FieldGroup>
        <Field data-invalid={!!errors.key}>
          <FieldLabel htmlFor="key">Chave Pix</FieldLabel>
          <Input
            id="key"
            inputMode="email"
            placeholder="CPF, CNPJ, celular ou e-mail"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            maxLength={100}
            aria-invalid={!!errors.key}
            aria-describedby="key-error"
            {...register("key", {
              // O tipo respondido era da chave anterior.
              onChange: () => setValue("keyType", undefined),
            })}
          />
          {checked.ok && !isAmbiguous && (
            <FieldDescription>Tipo da chave: {PIX_KEY_LABEL[checked.type]}</FieldDescription>
          )}
          {!isAmbiguous && <FieldError id="key-error">{keyError(key, errors.key?.message)}</FieldError>}
          {canUseWhatsapp && (
            <Button
              type="button"
              variant="link"
              className="my-0 justify-start"
              onClick={() => {
                setValue("key", whatsapp, { shouldDirty: true });
                setValue("keyType", "telefone", { shouldValidate: isSubmitted });
              }}
            >
              Usar {whatsapp}
            </Button>
          )}
        </Field>

        {isAmbiguous && (
          <div>
            <OptionGroup legend="Esses 11 números são">
              {(["telefone", "cpf"] as const).map((type) => (
                <Option
                  key={type}
                  name="keyType"
                  className="flex-1"
                  aria-invalid={!!errors.key}
                  checked={keyType === type}
                  onChange={() => setValue("keyType", type, { shouldDirty: true, shouldValidate: true })}
                >
                  {PIX_KEY_LABEL[type]}
                </Option>
              ))}
            </OptionGroup>
            <FieldError id="key-error" className="mt-2">
              {errors.key && (keyType ? keyError(key, errors.key.message) : "Escolha um dos dois.")}
            </FieldError>
          </div>
        )}

        <Field data-invalid={!!errors.receiverName}>
          <FieldLabel htmlFor="receiverName">Nome de quem recebe</FieldLabel>
          <Input
            id="receiverName"
            autoComplete="name"
            autoCapitalize="words"
            enterKeyHint="done"
            maxLength={60}
            className="text-ellipsis"
            aria-invalid={!!errors.receiverName}
            aria-describedby="receiverName-help receiverName-error"
            {...register("receiverName")}
          />
          <FieldDescription id="receiverName-help">
            O cliente confere este nome antes de pagar.
          </FieldDescription>
          <FieldError id="receiverName-error">{errors.receiverName?.message}</FieldError>
        </Field>

        {!isEditing && pix === null && (
          <Button type="button" variant="link" className="self-start" onClick={onDone}>
            Preencher depois
          </Button>
        )}
      </FieldGroup>
    </StepForm>
  );
}

/** As mensagens do core dizem o que está errado; aqui entra o que falta quando não há chave. */
function keyError(key: string, message?: string): string | undefined {
  if (!message) return undefined;
  if (key.trim() === "") return "Escreva a chave Pix.";
  return message === "Chave Pix não reconhecida"
    ? "Não reconhecemos essa chave. Confira se está completa."
    : message;
}
