"use client";

import { cents, priceRules } from "@racha/contracts";
import type { Court } from "@racha/contracts";
import {
  formatTime,
  formatWeekdays,
  parseCents,
  pricePlanFromRules,
  priceRulesFromPlan,
  weeklyPrices,
} from "@racha/core";
import type { OpeningHours, PricePlan } from "@racha/core";
import { useWatch } from "react-hook-form";
import type { FieldErrors } from "react-hook-form";
import * as z from "zod";
import { savePrices } from "../save";
import { PriceEditor } from "./price-editor";
import type { PriceErrors, PriceValues } from "./price-editor";
import { SameForAll } from "./same-for-all";
import { StepForm } from "./step-form";
import { DAY, minutesOf } from "./time-select";
import { useStepForm } from "./use-step-form";
import type { StepProps } from "./use-step-form";

interface CourtPrices extends PriceValues {
  id: string;
}

interface Values {
  /** Todas seguem o preço da primeira. */
  same: boolean;
  courts: CourtPrices[];
}

/** Os valores da tela como o core entende. O que ainda não é um valor fica sem preço. */
const planOf = ({ price, exceptions }: PriceValues): PricePlan => ({
  centsPerHour: parseCents(price) || null,
  exceptions: exceptions.flatMap(({ price, start, end, weekdays }) => {
    const centsPerHour = parseCents(price);
    return centsPerHour
      ? [{ weekdays, start: start || null, end: end || null, centsPerHour }]
      : [];
  }),
});

/** O que há de errado com um valor digitado, ou `undefined`. */
function priceProblem(price: string): string | undefined {
  const value = parseCents(price);
  if (value === null) return "Escreva só o valor. Exemplo: 120";
  if (value === 0) return "O valor precisa ser maior que zero.";
  return cents.safeParse(value).success ? undefined : "Confira o valor: ficou alto demais.";
}

/** Os horários entram na conta: horário aberto sem preço não pode ser salvo. */
const schemaFor = (saved: readonly Court[]) =>
  z
    .custom<Values>()
    .superRefine(({ same, courts }, context) => {
      courts.forEach((court, index) => {
        if (same && index > 0) return;
        const issue = (path: (string | number)[], message: string) =>
          context.addIssue({ code: "custom", path: ["courts", index, ...path], message });
        const applied = saved.filter(({ id }) => same || id === court.id);
        const before = context.issues.length;

        court.exceptions.forEach((exception, i) => {
          const problem = priceProblem(exception.price);
          if (problem) issue(["exceptions", i, "price"], problem);
          if (exception.weekdays.length === 0) {
            issue(["exceptions", i, "weekdays"], "Escolha ao menos um dia.");
          } else if (!problem && !applied.some(({ openingHours }) => isOpenDuring(openingHours, exception))) {
            issue(["exceptions", i, "weekdays"], "Nesses dias e horas a quadra está fechada.");
          }
        });
        if (court.price.trim() !== "") {
          const problem = priceProblem(court.price);
          if (problem) issue(["price"], problem);
        }
        if (context.issues.length > before) return;

        for (const { openingHours } of applied) {
          const rules = priceRulesFromPlan(openingHours, planOf(court));
          const missing = missingPrice(openingHours, rules);
          const checked = priceRules.safeParse(rules);
          if (missing) {
            issue(
              ["price"],
              court.exceptions.length > 0
                ? `Falta o valor de ${missing}.`
                : "Escreva quanto custa a hora.",
            );
          } else if (!checked.success) {
            issue(["price"], "São valores demais. Junte os horários que custam o mesmo.");
          } else continue;
          return;
        }
      });
    })
    .transform(({ same, courts }) =>
      courts.map((court) => ({
        id: court.id,
        priceRules: priceRulesFromPlan(
          saved.find(({ id }) => id === court.id)?.openingHours ?? [],
          planOf(same ? courts[0]! : court),
        ),
      })),
    );

export function PricesStep({ accountId, arena, setArena, isEditing, onDone, onBack }: StepProps) {
  const saved = arena!.courts;
  const { form, isRestored, discard, finish } = useStepForm<Values, z.output<ReturnType<typeof schemaFor>>>({
    accountId,
    step: "precos",
    schema: schemaFor(saved),
    saved: savedValues(saved),
    // As quadras podem ter mudado depois do rascunho.
    reconcile: (draft) => {
      const current = savedValues(saved);
      return {
        same: draft.same,
        courts: current.courts.map(
          (court) => draft.courts.find(({ id }) => id === court.id) ?? { ...draft.courts[0]!, id: court.id },
        ),
      };
    },
  });
  const { control, setValue, formState } = form;
  const [same, courts] = useWatch({ control, name: ["same", "courts"] });
  const hasPrice = saved.some(({ priceRules }) => priceRules.length > 0);

  const setPrices = (index: number, value: PriceValues) =>
    setValue(
      `courts.${index}`,
      { ...value, id: courts[index]!.id },
      { shouldDirty: true, shouldValidate: formState.isSubmitted },
    );

  function setSame(next: boolean) {
    setValue("same", next);
    if (!next) {
      setValue("courts", courts.map(({ id }) => ({ ...courts[0]!, id })));
    }
  }

  const editor = (index: number, label?: string) => {
    const { openingHours } = saved[index]!;
    const all = same ? saved.flatMap((court) => court.openingHours) : openingHours;
    return (
      <PriceEditor
        label={label}
        value={courts[index]!}
        onChange={(value) => setPrices(index, value)}
        openDays={[...new Set(all.map(({ weekday }) => weekday))]}
        openSpan={openSpan(all)}
        result={weeklyPrices(openingHours, priceRulesFromPlan(openingHours, planOf(courts[index]!)))}
        errors={priceErrors(courts[index]!, formState.errors.courts?.[index])}
      />
    );
  };

  return (
    <StepForm
      step="precos"
      title="Quanto custa a hora?"
      form={form}
      isEditing={isEditing}
      unsaved={hasPrice && isRestored && { onDiscard: discard }}
      onBack={onBack}
      onSave={async (prices) => {
        setArena(await savePrices(arena!, prices));
        finish();
        onDone();
      }}
    >
      <div className="grid gap-8">
        {saved.length > 1 && <SameForAll legend="Preço das quadras" value={same} onChange={setSame} />}
        {same
          ? editor(0)
          : saved.map((court, index) => (
              <section key={court.id} className="grid gap-3 not-first:border-t not-first:pt-6">
                <h2 className="text-lg font-semibold break-words">{court.name}</h2>
                {editor(index)}
              </section>
            ))}
      </div>
    </StepForm>
  );
}

function savedValues(courts: readonly Court[]): Values {
  const values = courts.map(({ id, openingHours, priceRules }) => {
    const { centsPerHour, exceptions } = pricePlanFromRules(openingHours, priceRules);
    return {
      id,
      price: toText(centsPerHour),
      exceptions: exceptions.map(({ weekdays, start, end, centsPerHour }) => ({
        weekdays,
        start: start ?? "",
        end: end ?? "",
        price: toText(centsPerHour),
      })),
    };
  });
  const [first] = values.map(({ id: _, ...prices }) => JSON.stringify(prices));
  return {
    same: values.every(({ id: _, ...prices }) => JSON.stringify(prices) === first),
    courts: values,
  };
}

/** 12050 → "120,50"; 12000 → "120". */
const toText = (value: number | null) =>
  value === null ? "" : `${Math.floor(value / 100)}${value % 100 ? `,${String(value % 100).padStart(2, "0")}` : ""}`;

const isOpenDuring = (
  openingHours: readonly OpeningHours[],
  exception: PriceValues["exceptions"][number],
) =>
  priceRulesFromPlan(openingHours, planOf({ price: "", exceptions: [exception] })).length > 0;

/** "seg. a sex., das 8h às 18h": o primeiro horário aberto sem preço. */
function missingPrice(
  openingHours: readonly OpeningHours[],
  rules: ReturnType<typeof priceRulesFromPlan>,
): string | undefined {
  for (const { weekdays, parts } of weeklyPrices(openingHours, rules)) {
    const missing = parts.find(({ centsPerHour }) => centsPerHour === null);
    if (missing) {
      return `${formatWeekdays(weekdays)}, das ${formatTime(missing.start)} às ${formatTime(missing.end)}`;
    }
  }
  return undefined;
}

/** Da hora em que a primeira quadra abre à hora em que a última fecha. */
const openSpan = (openingHours: readonly OpeningHours[]) => ({
  from: Math.min(...openingHours.map(({ start }) => minutesOf(start))),
  until: Math.max(
    ...openingHours.map(({ start, end }) => minutesOf(end) + (end <= start ? DAY : 0)),
  ),
});

function priceErrors(
  { exceptions }: CourtPrices,
  errors?: FieldErrors<CourtPrices>,
): PriceErrors | undefined {
  return (
    errors && {
      price: errors.price?.message,
      exceptions: exceptions.map((_, index) => ({
        price: errors.exceptions?.[index]?.price?.message,
        weekdays: errors.exceptions?.[index]?.weekdays?.message,
      })),
    }
  );
}
