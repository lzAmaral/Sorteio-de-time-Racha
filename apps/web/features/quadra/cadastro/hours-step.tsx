"use client";

import { courtInput, MAX_COURTS, openingHours } from "@racha/contracts";
import {
  formatWeekdays,
  groupOpeningHours,
  openingHoursFromGroups,
  overlappingDays,
} from "@racha/core";
import type { HoursGroup } from "@racha/core";
import { cn } from "cn";
import { Plus, X } from "lucide-react";
import { useFieldArray, useWatch } from "react-hook-form";
import type { FieldErrors } from "react-hook-form";
import * as z from "zod";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { toast, Toaster } from "@/components/ui/toast";
import { isApiError } from "@/lib/api";
import { saveStep } from "../drafts";
import { saveCourts } from "../save";
import { HoursEditor, USUAL_HOURS } from "./hours-editor";
import type { HoursErrors } from "./hours-editor";
import { SameForAll } from "./same-for-all";
import { StepForm } from "./step-form";
import { useStepForm } from "./use-step-form";
import type { StepProps } from "./use-step-form";

interface CourtValues {
  /** Vira a `requestId` ao criar: repetir o envio não cria outra. */
  key: string;
  id: string | null;
  name: string;
  hours: HoursGroup[];
}

interface Values {
  /** Todas seguem o horário da primeira. */
  same: boolean;
  courts: CourtValues[];
  /** Quadras salvas que a pessoa tirou da lista. */
  removed: string[];
}

const schema = z
  .custom<Values>()
  .superRefine(({ same, courts }, context) => {
    courts.forEach(({ name, hours }, index) => {
      const issue = (path: (string | number)[], message: string) =>
        context.addIssue({ code: "custom", path: ["courts", index, ...path], message });

      if (!courtInput.shape.name.safeParse(name).success) issue(["name"], "Dê um nome à quadra.");
      if (same && index > 0) return;

      const before = context.issues.length;
      hours.forEach(({ weekdays, end }, group) => {
        if (weekdays.length === 0) issue(["hours", group, "weekdays"], "Escolha ao menos um dia.");
        if (end === "") issue(["hours", group, "end"], "Escolha a hora de fechar.");
      });
      if (context.issues.length > before) return;

      const ranges = openingHoursFromGroups(hours);
      const overlap = overlappingDays(ranges);
      const checked = openingHours.safeParse(ranges);
      if (overlap) {
        const [day, next] = overlap.map((weekday) => formatWeekdays([weekday]));
        issue(["hours"], `O horário de ${day} termina depois que o de ${next} começa. Ajuste um dos dois.`);
      } else if (!checked.success) {
        issue(["hours"], checked.error.issues[0]!.message);
      }
    });
  })
  .transform(({ same, courts, removed }) => ({
    removed,
    courts: courts.map(({ key, id, name, hours }) => ({
      key,
      id,
      name: name.trim(),
      openingHours: openingHoursFromGroups(same ? courts[0]!.hours : hours),
    })),
  }));

export function HoursStep({ accountId, arena, setArena, isEditing, onDone, onBack }: StepProps) {
  const { form, isRestored, discard, finish } = useStepForm<Values, z.output<typeof schema>>({
    accountId,
    step: "horarios",
    schema,
    saved: savedValues(arena!.courts),
  });
  const { control, register, setValue, formState } = form;
  const { fields, append, remove, insert } = useFieldArray({ control, name: "courts", keyName: "rowId" });
  const [same, courts, removed] = useWatch({ control, name: ["same", "courts", "removed"] });
  const errors = formState.errors.courts;
  const isMany = courts.length > 1;

  const setHours = (index: number, hours: HoursGroup[]) =>
    setValue(`courts.${index}.hours`, hours, {
      shouldDirty: true,
      shouldValidate: formState.isSubmitted,
    });

  function addCourt() {
    const model = courts[same ? 0 : courts.length - 1]!;
    append(
      { key: crypto.randomUUID(), id: null, name: freeName(courts), hours: model.hours },
      { shouldFocus: false },
    );
  }

  function removeCourt(index: number) {
    const court = courts[index]!;
    remove(index);
    if (court.id) setValue("removed", [...removed, court.id]);
    // As outras seguiam a primeira; a nova primeira precisa ter o mesmo horário.
    if (same && index === 0) setValue("courts.0.hours", court.hours);
    toast.add({
      title: `${court.name || "Quadra"} saiu da lista`,
      timeout: 5000,
      actionProps: {
        children: "Desfazer",
        onClick: () => {
          // O aviso leva meio segundo para sumir: o segundo toque não pode repetir a quadra.
          if (form.getValues("courts").some(({ key }) => key === court.key)) return;
          insert(index, court, { shouldFocus: false });
          setValue("removed", form.getValues("removed").filter((id) => id !== court.id));
          toast.close();
        },
      },
    });
  }

  /** A API recusou apagar: quadra com reserva marcada volta para a lista. */
  function restoreRemoved() {
    const back = savedValues(arena!.courts).courts.filter(({ id }) => removed.includes(id!));
    setValue("removed", []);
    append(back, { shouldFocus: false });
  }

  function setSame(next: boolean) {
    setValue("same", next);
    if (!next) courts.forEach((_, i) => setValue(`courts.${i}.hours`, courts[0]!.hours));
  }

  return (
    <Toaster>
      <StepForm
        step="horarios"
        title={isMany ? "Quando as quadras abrem?" : "Quando a quadra abre?"}
        form={form}
        isEditing={isEditing}
        unsaved={arena!.courts.length > 0 && isRestored && { onDiscard: discard }}
        onBack={onBack}
        onSave={async (values) => {
          // Guarda as `requestId` antes de enviar: se a página recarregar no meio, são as mesmas.
          saveStep(accountId, "horarios", form.getValues());
          try {
            await saveCourts(arena!, values, (saved, index, court) => {
              setArena(saved);
              // Sem isto, tentar de novo trataria a quadra já criada como nova.
              if (index !== undefined && court) setValue(`courts.${index}.id`, court.id);
            });
          } catch (error) {
            if (isApiError(error, "court_in_use")) restoreRemoved();
            throw error;
          }
          finish();
          onDone();
        }}
      >
        {same && (
          <HoursEditor
            value={courts[0]!.hours}
            onChange={(hours) => setHours(0, hours)}
            errors={hoursErrors(courts[0]!, errors?.[0])}
          />
        )}

        {isMany && (
          <section className={cn("grid gap-4", same && "mt-8 border-t pt-6")}>
            <h2 className="text-lg font-semibold">Suas quadras</h2>
            <SameForAll legend="Horário das quadras" value={same} onChange={setSame} />
            {fields.map((field, index) => (
              <div key={field.rowId} className="grid gap-4">
                {!same && index > 0 && <Separator className="mt-2" />}
                <div>
                  <div className="flex items-center gap-1">
                    <Input
                      aria-label={`Nome da quadra ${index + 1}`}
                      aria-invalid={!!errors?.[index]?.name}
                      autoCapitalize="words"
                      enterKeyHint="done"
                      maxLength={40}
                      {...register(`courts.${index}.name`)}
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="-mr-2"
                      aria-label={`Tirar ${courts[index]?.name || "esta quadra"}`}
                      onClick={() => removeCourt(index)}
                    >
                      <X />
                    </Button>
                  </div>
                  <FieldError className="mt-2">{errors?.[index]?.name?.message}</FieldError>
                </div>
                {!same && courts[index] && (
                  <HoursEditor
                    value={courts[index].hours}
                    onChange={(hours) => setHours(index, hours)}
                    errors={hoursErrors(courts[index], errors?.[index])}
                  />
                )}
              </div>
            ))}
          </section>
        )}

        {courts.length < MAX_COURTS && (
          <Button type="button" variant="outline" className="mt-4" onClick={addCourt}>
            <Plus /> {isMany ? "Mais uma quadra" : "Tenho mais de uma quadra"}
          </Button>
        )}
      </StepForm>
    </Toaster>
  );
}

function savedValues(courts: NonNullable<StepProps["arena"]>["courts"]): Values {
  const values = courts.map(({ id, name, openingHours }) => ({
    key: id,
    id,
    name,
    hours: openingHours.length > 0 ? groupOpeningHours(openingHours) : [USUAL_HOURS],
  }));
  return {
    same: values.every(({ hours }) => JSON.stringify(hours) === JSON.stringify(values[0]!.hours)),
    courts:
      values.length > 0
        ? values
        : [{ key: crypto.randomUUID(), id: null, name: "Quadra 1", hours: [USUAL_HOURS] }],
    removed: [],
  };
}

/** "Quadra 3", pulando nome que já existe. */
function freeName(courts: CourtValues[]): string {
  const names = new Set(courts.map(({ name }) => name.trim().toLowerCase()));
  let number = courts.length + 1;
  while (names.has(`quadra ${number}`)) number++;
  return `Quadra ${number}`;
}

function hoursErrors(
  { hours }: CourtValues,
  errors?: FieldErrors<CourtValues>,
): HoursErrors | undefined {
  return (
    errors?.hours && {
      message: errors.hours.message,
      groups: hours.map((_, index) => ({
        weekdays: errors.hours?.[index]?.weekdays?.message,
        end: errors.hours?.[index]?.end?.message,
      })),
    }
  );
}
