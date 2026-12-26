"use client";

import { arenaPatch } from "@racha/contracts";
import type { Arena } from "@racha/contracts";
import { useId } from "react";
import { useWatch } from "react-hook-form";
import * as z from "zod";
import { FieldDescription, FieldError } from "@/components/ui/field";
import { Option, OptionGroup } from "@/components/ui/option";
import { Textarea } from "@/components/ui/textarea";
import { formatMinutes } from "../format";
import { patchArena } from "../save";
import { StepForm } from "./step-form";
import { useStepForm } from "./use-step-form";
import type { StepProps } from "./use-step-form";

interface Values {
  /** Texto que o cliente lê. Vazio: a página não fala de cancelamento. */
  policy: string;
  isCustom: boolean;
  minLeadMinutes: number;
  holdMinutes: number;
}

const policyFor = (hours: number) =>
  `Cancelando até ${hours} horas antes, o valor é devolvido. Depois disso, não há devolução.`;

const POLICIES = [6, 12, 24].map((hours) => ({ label: `${hours}h antes`, text: policyFor(hours) }));

const LEAD_MINUTES = [0, 60, 120, 360, 1440];
const HOLD_MINUTES = [30, 60, 120, 360];

/** Três por linha: com o texto curto, cabem em 360 px. */
const THREE_COLUMNS = "[&>div]:grid [&>div]:grid-cols-3";

/** Um dia para desistir, uma hora para se organizar e uma hora para responder. */
const SUGGESTED: Values = {
  policy: policyFor(24),
  isCustom: false,
  minLeadMinutes: 60,
  holdMinutes: 60,
};

const schema = z
  .object({
    policy: z.string().max(500),
    isCustom: z.boolean(),
    minLeadMinutes: z.number(),
    holdMinutes: z.number(),
  })
  .transform(({ policy, minLeadMinutes, holdMinutes }) => ({
    cancellationPolicy: policy.trim() || null,
    minLeadMinutes,
    holdMinutes,
  }))
  // Confere com o contrato o que vai ser enviado.
  .refine((data) => arenaPatch.safeParse(data).success);

export function RulesStep({ accountId, arena, setArena, isEditing, onDone, onBack }: StepProps) {
  const { form, isRestored, discard, finish } = useStepForm<Values, z.output<typeof schema>>({
    accountId,
    step: "regras",
    schema,
    messages: { policy: "Use até 500 letras." },
    saved: savedValues(arena!, isEditing),
  });
  const { control, register, setValue, formState } = form;
  const { errors } = formState;
  const [policy, isCustom, minLeadMinutes, holdMinutes] = useWatch({
    control,
    name: ["policy", "isCustom", "minLeadMinutes", "holdMinutes"],
  });

  return (
    <StepForm
      step="regras"
      title="Regras da reserva"
      intro={!isEditing && "Já marcamos o mais comum. Mude só se precisar."}
      form={form}
      isEditing={isEditing}
      unsaved={isEditing && isRestored && { onDiscard: discard }}
      submitLabel="Ver minha página"
      onBack={onBack}
      onSave={async (values) => {
        setArena(await patchArena(arena!, values));
        finish();
        onDone();
      }}
    >
      <div className="grid gap-6">
        <div>
          <OptionGroup legend="Cancelamento com devolução até" className={THREE_COLUMNS}>
            {POLICIES.map(({ label, text }) => (
              <Option
                key={label}
                name="policy"
                className="px-2"
                checked={!isCustom && policy === text}
                onChange={() => {
                  setValue("isCustom", false);
                  setValue("policy", text, { shouldDirty: true });
                }}
              >
                {label}
              </Option>
            ))}
            <Option
              name="policy"
              className="px-2"
              checked={isCustom}
              onChange={() => setValue("isCustom", true, { shouldDirty: true })}
            >
              Outra regra
            </Option>
          </OptionGroup>
          {isCustom ? (
            <>
              <Textarea
                aria-label="Regra de cancelamento"
                placeholder="Escreva a sua regra. Em branco, a página não fala de cancelamento."
                className="mt-2"
                maxLength={500}
                aria-invalid={!!errors.policy}
                {...register("policy")}
              />
              <FieldError className="mt-2">{errors.policy?.message}</FieldError>
            </>
          ) : (
            policy && <FieldDescription className="pt-2">{policy}</FieldDescription>
          )}
        </div>

        <Minutes
          legend="O cliente pode pedir até"
          options={LEAD_MINUTES}
          value={minLeadMinutes}
          labelOf={(minutes) => (minutes === 0 ? "Na hora" : `${shortMinutes(minutes)} antes`)}
          onChange={(minutes) => setValue("minLeadMinutes", minutes, { shouldDirty: true })}
        />

        <Minutes
          legend="Tempo para você responder"
          options={HOLD_MINUTES}
          value={holdMinutes}
          labelOf={(minutes) => (minutes < 60 ? shortMinutes(minutes) : formatMinutes(minutes))}
          onChange={(minutes) => setValue("holdMinutes", minutes, { shouldDirty: true })}
          help="Enquanto isso, o horário fica reservado para quem pediu. Depois, volta a ficar livre."
        />
      </div>
    </StepForm>
  );
}

function Minutes({
  legend,
  options,
  value,
  labelOf,
  onChange,
  help,
}: {
  legend: string;
  options: number[];
  value: number;
  labelOf: (minutes: number) => string;
  onChange: (minutes: number) => void;
  help?: string;
}) {
  const name = useId();
  // Valor salvo por outro caminho também precisa aparecer.
  const all = [...new Set([...options, value])].sort((a, b) => a - b);
  return (
    <div>
      <OptionGroup legend={legend} className={THREE_COLUMNS}>
        {all.map((minutes) => (
          <Option
            key={minutes}
            name={name}
            className="px-2"
            checked={minutes === value}
            onChange={() => onChange(minutes)}
          >
            {labelOf(minutes)}
          </Option>
        ))}
      </OptionGroup>
      {help && <FieldDescription className="pt-2">{help}</FieldDescription>}
    </div>
  );
}

/** "30 min", "1h", "1h30", "24h". */
const shortMinutes = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h${minutes % 60 || ""}`;

/** Quem nunca passou por aqui vê as sugestões; quem edita vê o que está valendo. */
function savedValues(
  { cancellationPolicy, minLeadMinutes, holdMinutes }: Arena,
  isEditing: boolean,
): Values {
  const isUntouched = cancellationPolicy === null && minLeadMinutes === 0 && holdMinutes === 60;
  if (isUntouched && !isEditing) return SUGGESTED;
  const policy = cancellationPolicy ?? "";
  return {
    policy,
    isCustom: !POLICIES.some(({ text }) => text === policy),
    minLeadMinutes,
    holdMinutes,
  };
}
