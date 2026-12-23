import type { Arena } from "@racha/contracts";
import {
  formatCents,
  formatTime,
  formatWeekdays,
  groupOpeningHours,
  pricePlanFromRules,
} from "@racha/core";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { cn } from "cn";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatMinutes, formatPhone, PIX_KEY_LABEL } from "../format";
import { pendingSteps, STEP_NAME, STEPS } from "../steps";
import type { StepId } from "../steps";

/** O cadastro inteiro em uma tela, cada parte com o que está valendo. */
export function Overview({ arena, onEdit }: { arena: Arena; onEdit: (step: StepId) => void }) {
  const pending = pendingSteps(arena);
  return (
    <>
      <header className="flex h-16 items-center gap-1">
        <Link
          href="/painel"
          aria-label="Voltar ao início"
          className={buttonVariants({ variant: "ghost", size: "icon", className: "-ml-3" })}
        >
          <ArrowLeft />
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">Cadastro</h1>
      </header>
      <main className="flex-1 pb-8">
        <ul className="divide-y border-y">
          {STEPS.map((step) => (
            <li key={step}>
              <button
                type="button"
                onClick={() => onEdit(step)}
                className="-mx-4 flex w-[calc(100%+2rem)] items-center gap-3 px-4 py-3.5 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-muted"
              >
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{STEP_NAME[step]}</span>
                  {summaryOf(step, arena).map((line) => (
                    <span key={line} className="mt-0.5 block break-words text-muted-foreground">
                      {line}
                    </span>
                  ))}
                </span>
                {pending.includes(step) && <Badge variant="pending">Falta</Badge>}
                <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
        {arena.courts.length > 0 && (
          <Link
            href="/painel/previa"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-6 w-full")}
          >
            Ver prévia
          </Link>
        )}
      </main>
    </>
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
              `${capitalized(formatWeekdays(weekdays))}, ${formatTime(start)} às ${formatTime(end)}`,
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
