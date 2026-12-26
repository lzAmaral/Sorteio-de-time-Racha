"use client";

import { arenaInput } from "@racha/contracts";
import * as z from "zod";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { arenaRequestId } from "../drafts";
import { formatPhone } from "../format";
import { createArena, patchArena } from "../save";
import { AccountLine } from "../sign-out";
import { StepForm } from "./step-form";
import { useStepForm } from "./use-step-form";
import type { StepProps } from "./use-step-form";

const { name, whatsapp, city, address } = arenaInput.shape;

const schema = z.object({
  name,
  whatsapp,
  city,
  /** Campo vazio é "sem endereço". */
  address: z
    .string()
    .transform((text) => text.trim() || null)
    .pipe(address.unwrap()),
});

const MESSAGES = {
  name: "Escreva o nome da quadra.",
  city: "Escreva a cidade.",
  address: "Use até 120 letras.",
};

export function ArenaStep({ accountId, arena, setArena, isEditing, onDone, onBack }: StepProps) {
  const { form, isRestored, discard, finish } = useStepForm({
    accountId,
    step: "quadra",
    schema,
    messages: MESSAGES,
    saved: {
      name: arena?.name ?? "",
      whatsapp: arena ? formatPhone(arena.whatsapp) : "",
      city: arena?.city ?? "",
      address: arena?.address ?? "",
    },
  });
  const { register, formState, setValue } = form;
  const { errors } = formState;

  return (
    <StepForm
      step="quadra"
      title={isEditing ? "Sua quadra" : "Vamos montar a página da sua quadra"}
      intro={!isEditing && !arena && "Leva uns 5 minutos. Se precisar parar, continue depois de onde estava."}
      form={form}
      isEditing={isEditing}
      unsaved={arena !== null && isRestored && { onDiscard: discard }}
      onBack={onBack}
      onSave={async (values) => {
        setArena(
          arena
            ? await patchArena(arena, values)
            : await createArena(arenaRequestId(accountId), values),
        );
        finish();
        onDone();
      }}
    >
      <FieldGroup>
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="name">Nome da quadra</FieldLabel>
          <Input
            id="name"
            placeholder="Ex.: Arena do Zé"
            autoComplete="organization"
            autoCapitalize="words"
            enterKeyHint="next"
            maxLength={60}
            className="text-ellipsis"
            aria-invalid={!!errors.name}
            aria-describedby="name-error"
            {...register("name")}
          />
          <FieldError id="name-error">{errors.name?.message}</FieldError>
        </Field>

        <Field data-invalid={!!errors.whatsapp}>
          <FieldLabel htmlFor="whatsapp">WhatsApp que recebe os pedidos</FieldLabel>
          <Input
            id="whatsapp"
            type="tel"
            inputMode="tel"
            placeholder="(81) 99876-5432"
            autoComplete="tel"
            enterKeyHint="next"
            maxLength={30}
            aria-invalid={!!errors.whatsapp}
            aria-describedby="whatsapp-error"
            {...register("whatsapp", {
              onBlur: (event: React.FocusEvent<HTMLInputElement>) => {
                const formatted = formatPhone(event.target.value);
                if (formatted !== event.target.value) setValue("whatsapp", formatted);
              },
            })}
          />
          <FieldError id="whatsapp-error">
            {errors.whatsapp && "Confira o DDD e o número."}
          </FieldError>
        </Field>

        <Field data-invalid={!!errors.city}>
          <FieldLabel htmlFor="city">Cidade</FieldLabel>
          <Input
            id="city"
            autoComplete="address-level2"
            autoCapitalize="words"
            enterKeyHint="next"
            maxLength={40}
            className="text-ellipsis"
            aria-invalid={!!errors.city}
            aria-describedby="city-error"
            {...register("city")}
          />
          <FieldError id="city-error">{errors.city?.message}</FieldError>
        </Field>

        <Field data-invalid={!!errors.address}>
          <FieldLabel htmlFor="address">Endereço (opcional)</FieldLabel>
          <Input
            id="address"
            placeholder="Rua, número e bairro"
            autoComplete="street-address"
            autoCapitalize="words"
            enterKeyHint="done"
            maxLength={120}
            className="text-ellipsis"
            aria-invalid={!!errors.address}
            aria-describedby="address-error"
            {...register("address")}
          />
          <FieldError id="address-error">{errors.address?.message}</FieldError>
        </Field>
      </FieldGroup>
      {!arena && <AccountLine action="Trocar" />}
    </StepForm>
  );
}
