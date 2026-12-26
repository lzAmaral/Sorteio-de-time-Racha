import type { Arena } from "@racha/contracts";
import {
  formatCents,
  formatHours,
  formatWeekdays,
  groupOpeningHours,
  pricePlanFromRules,
} from "@racha/core";
import { cn } from "cn";
import { Check, ChevronRight } from "lucide-react";
import Link from "next/link";
import { ActionBar } from "@/components/ui/action-bar";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { BackBar } from "../back-bar";
import { formatMinutes, formatPhone, PIX_KEY_LABEL } from "../format";
import { AccountLine } from "../sign-out";
import { pendingSteps, STEP_NAME, STEPS } from "../steps";
import type { StepId } from "../steps";

/** O botão que leva ao que falta. Só estes três impedem de publicar. */
const COMPLETE: Partial<Record<StepId, string>> = {
  horarios: "Informar os horários",
  precos: "Informar o preço",
  pix: "Informar o Pix",
};

/**
 * O cadastro inteiro em uma tela, cada parte com o que está valendo. Antes de publicar, é
 * também o início do painel, e diz o que falta.
 */
export function Overview({
  arena,
  onEdit,
}: {
  arena: Arena;
  /** Quem já está no cadastro troca de passo sem abrir outra página. */
  onEdit?: (step: StepId) => void;
}) {
  const pending = pendingSteps(arena);
  const isDraft = arena.publishedAt === null;
  return (
    <>
      {!isDraft && <BackBar href="/painel">Agenda</BackBar>}
      <main className="flex-1 pt-6 pb-8">
        {isDraft ? <DraftHeading isReady={pending.length === 0} /> : <h1 className="type-display">Cadastro</h1>}
        <ul className="mt-6">
          {STEPS.map((step) => {
            const isPending = pending.includes(step);
            const summary = summaryOf(step, arena);
            const lines = isPending && summary.length === 0 ? ["Sem isto, não dá para publicar"] : summary;
            return (
              <li key={step} className="border-b border-divider">
                <Link
                  href={`/painel/cadastro?editar=${step}`}
                  onNavigate={(event) => {
                    if (!onEdit) return;
                    event.preventDefault();
                    onEdit(step);
                  }}
                  className="-mx-4 flex w-[calc(100%+2rem)] items-center gap-4 px-4 py-3 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-muted-pressed"
                >
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold">{STEP_NAME[step]}</span>
                    {lines.map((line) => (
                      <span key={line} className="line-clamp-3 wrap-anywhere text-muted-foreground">
                        {line}
                      </span>
                    ))}
                  </span>
                  {isPending ? (
                    <Badge variant="pending" size="sm">
                      Falta
                    </Badge>
                  ) : !isDraft ? (
                    <ChevronRight aria-hidden="true" className="size-5 shrink-0" />
                  ) : step === "mensalistas" ? (
                    <span className="text-muted-foreground">Opcional</span>
                  ) : (
                    <span className="flex items-center gap-2 font-semibold text-success">
                      <Check aria-hidden="true" className="size-5" /> Pronto
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
        {isDraft && <AccountLine action="Sair" />}
      </main>
      <NextAction pending={pending[0]} isDraft={isDraft} hasCourts={arena.courts.length > 0} />
    </>
  );
}

function DraftHeading({ isReady }: { isReady: boolean }) {
  return (
    <>
      <p className="text-muted-foreground">Rascunho · só você está vendo</p>
      <h1 className="mt-1 type-display">
        {isReady ? "Cadastro pronto" : "Falta pouco para a sua página ficar pronta"}
      </h1>
      <p className="mt-1">
        {isReady
          ? "Seus clientes só veem a página depois que você publicar."
          : "O que você já preencheu está salvo."}
      </p>
    </>
  );
}

/** Completar o que falta, publicar ou, com a página já no ar, só conferir. */
function NextAction({
  pending,
  isDraft,
  hasCourts,
}: {
  pending: StepId | undefined;
  isDraft: boolean;
  hasCourts: boolean;
}) {
  const main = buttonVariants({ size: "lg", className: "flex-1" });
  if (!pending && isDraft) {
    return (
      <ActionBar>
        <Link href="/painel/previa" className={main}>
          Ver e publicar
        </Link>
      </ActionBar>
    );
  }
  return (
    <ActionBar>
      {pending && (
        <Link href={`/painel/cadastro?passo=${pending}`} className={main}>
          {COMPLETE[pending]}
        </Link>
      )}
      {hasCourts && (
        <Link
          href="/painel/previa"
          className={cn(buttonVariants({ size: "lg", variant: "outline" }), !pending && "flex-1")}
        >
          Ver prévia
        </Link>
      )}
    </ActionBar>
  );
}

function summaryOf(step: StepId, arena: Arena): string[] {
  const { courts, pix } = arena;
  switch (step) {
    case "quadra":
      return [arena.name, formatPhone(arena.whatsapp)];
    case "horarios": {
      const hours = distinct(
        courts.map(({ openingHours }) =>
          groupOpeningHours(openingHours).map(
            ({ weekdays, start, end }) =>
              `${capitalized(formatWeekdays(weekdays))}, ${formatHours(start, end)}`,
          ),
        ),
      );
      const names = courts.map(({ name }) => name).join(", ");
      return courts.length > 1 ? [names, ...(hours ?? ["Horário diferente em cada quadra"])] : (hours ?? []);
    }
    case "precos": {
      const prices = distinct(
        courts.map(({ openingHours, priceRules }) => {
          const plan = pricePlanFromRules(openingHours, priceRules);
          return [plan.centsPerHour, ...plan.exceptions.map(({ centsPerHour }) => centsPerHour)]
            .filter((value) => value !== null)
            .map((value) => formatCents(value, { short: true }));
        }),
      );
      if (!prices) return ["Preço diferente em cada quadra"];
      return prices.length > 0 ? [`${[...new Set(prices)].join(", ")} por hora`] : [];
    }
    case "mensalistas":
      return ["Quem joga toda semana no mesmo horário"];
    case "pix":
      return pix
        ? [
            `${PIX_KEY_LABEL[pix.keyType]}: ${pix.keyType === "telefone" ? formatPhone(pix.key) : pix.key}`,
            pix.receiverName,
          ]
        : [];
    case "regras":
      return [
        arena.cancellationPolicy ?? "Sem regra de cancelamento",
        `${formatMinutes(arena.holdMinutes)} para responder um pedido`,
      ];
  }
}

/** O valor comum a todas as quadras, ou `undefined` se alguma for diferente. */
function distinct(perCourt: string[][]): string[] | undefined {
  const [first = []] = perCourt;
  return perCourt.every((lines) => lines.join() === first.join()) ? first : undefined;
}

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
