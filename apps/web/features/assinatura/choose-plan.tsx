import type { Arena, BillingPlan } from "@racha/contracts";
import { formatCents, paidPeriod, subscriptionStatus } from "@racha/core";
import { Check } from "lucide-react";
import { useState } from "react";
import { Option, OptionGroup } from "@/components/ui/option";
import { BackBar } from "@/features/quadra/back-bar";
import { formatDay, formatDaysLeft } from "./format";
import { PayBar } from "./pay-bar";
import { PLAN_IDS, planName, PLANS, savingCents } from "./plans";

const INCLUDED = [
  "Reservas sem limite",
  "Sem comissão",
  "O aluguel cai direto na sua conta",
];

/** Primeira assinatura e renovação. */
export function ChoosePlan({
  arena,
  plan,
  onChange,
  onPay,
  isOpening,
  failure,
  backTo,
}: {
  arena: Arena;
  plan: BillingPlan;
  onChange: (plan: BillingPlan) => void;
  onPay: () => void;
  isOpening: boolean;
  failure: unknown;
  backTo: string;
}) {
  const [now] = useState(() => Date.now());
  const { months, amountCents } = PLANS[plan];
  const { endsAt } = paidPeriod({ paidAt: now, paidUntil: arena.paidUntil, months });
  const isActive = arena.paidUntil !== null && arena.paidUntil > now;

  return (
    <>
      <BackBar href={backTo}>{arena.name}</BackBar>
      <main className="flex-1 pt-6 pb-8">
        <Situation arena={arena} now={now} />
        <OptionGroup legend="Por quanto tempo" className="mt-6 [&>legend]:type-title">
          {PLAN_IDS.map((id) => (
            <Option
              key={id}
              name="plano"
              value={id}
              checked={id === plan}
              // Durante o envio, o plano é o que foi enviado.
              onChange={() => !isOpening && onChange(id)}
              className="w-full items-stretch py-3 text-left"
            >
              <PlanLine plan={id} />
            </Option>
          ))}
        </OptionGroup>
        <p className="mt-4 text-muted-foreground">
          {isActive ? "Vai valer" : "Pagando hoje, vale"} até{" "}
          <strong className="text-foreground">{formatDay(endsAt)}</strong>. Não renova sozinho{isActive ? "." : ". Se renovar antes do fim, o prazo soma."}
        </p>
      </main>

      <PayBar
        arena={arena}
        plan={plan}
        label={`Pagar ${formatCents(amountCents)} com Pix`}
        isOpening={isOpening}
        failure={failure}
        onPay={onPay}
      />
    </>
  );
}

/** Marcador, prazo e valor. A economia só aparece no plano que tem alguma. */
function PlanLine({ plan }: { plan: BillingPlan }) {
  const saving = savingCents(plan);
  return (
    <span className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="grid size-6 shrink-0 place-items-center rounded-full border border-current after:size-3 after:rounded-full group-has-checked/option:after:bg-current"
      />
      <span className="min-w-0 flex-1">
        <span className="block type-title">{planName(plan)}</span>
        {saving > 0 && (
          <span className="block leading-6 font-normal text-muted-foreground group-has-checked/option:text-selected-foreground">
            {formatCents(saving, { short: true })} a menos que pagar mês a mês
          </span>
        )}
      </span>
      <span className="shrink-0 type-title">{formatCents(PLANS[plan].amountCents, { short: true })}</span>
    </span>
  );
}

function Situation({ arena, now }: { arena: Arena; now: number }) {
  const { status, daysLeft } = subscriptionStatus(arena.paidUntil, now);
  const day = arena.paidUntil !== null && formatDay(arena.paidUntil);
  if (status === "em-dia" || status === "vence-logo") {
    return (
      <Heading
        title={
          status === "em-dia"
            ? `Mensalidade paga até ${day}`
            : `Sua mensalidade vence ${formatDaysLeft(daysLeft)}`
        }
      >
        <p className="mt-2">
          {status === "vence-logo" && `Está paga até ${day}. `}Se renovar agora, o novo período
          começa no fim deste.
        </p>
      </Heading>
    );
  }
  if (status === "vencida" && arena.publishedAt !== null) {
    return (
      <Heading title="Renove para voltar a receber pedidos">
        <p className="mt-2">
          A mensalidade venceu em {day}. Sua página abre, mas não aceita pedidos novos. A agenda e
          as reservas continuam funcionando.
        </p>
      </Heading>
    );
  }
  return (
    <Heading title="Assine para publicar sua página">
      <ul className="mt-3 grid gap-2">
        {INCLUDED.map((item) => (
          <li key={item} className="flex items-center gap-2">
            <Check aria-hidden="true" className="size-5 shrink-0" /> {item}
          </li>
        ))}
      </ul>
    </Heading>
  );
}

const Heading = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div>
    <h1 className="type-display">{title}</h1>
    {children}
  </div>
);
