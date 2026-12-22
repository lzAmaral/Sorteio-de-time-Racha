import type { Arena, BillingPlan } from "@racha/contracts";
import { formatCents, paidPeriod, subscriptionStatus } from "@racha/core";
import { ArrowLeft, Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Option, OptionGroup } from "@/components/ui/option";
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
      <header className="flex h-16 items-center">
        <Link
          href={backTo}
          aria-label="Voltar"
          className={buttonVariants({ variant: "ghost", size: "icon", className: "-ml-3" })}
        >
          <ArrowLeft />
        </Link>
      </header>
      <main className="flex-1 pb-8">
        <Situation arena={arena} now={now} />
        <OptionGroup legend="Por quanto tempo" className="mt-6">
          {PLAN_IDS.map((id) => (
            <Option
              key={id}
              name="plano"
              value={id}
              checked={id === plan}
              // Durante o envio, o plano é o que foi enviado.
              onChange={() => !isOpening && onChange(id)}
              className="w-full items-stretch px-4 py-3 text-left"
              description={
                savingCents(id) > 0
                  ? `${formatCents(savingCents(id), { short: true })} a menos que pagar mês a mês`
                  : undefined
              }
            >
              <span className="flex items-baseline justify-between gap-3">
                {planName(id)}
                <span className="text-2xl leading-8 font-semibold">
                  {formatCents(PLANS[id].amountCents, { short: true })}
                </span>
              </span>
            </Option>
          ))}
        </OptionGroup>
        <p className="mt-4 text-muted-foreground">
          {isActive ? "Vai valer" : "Pagando hoje, vale"} até{" "}
          <span className="font-medium text-foreground tabular-nums">{formatDay(endsAt)}</span>. Não
          renova sozinho{isActive ? "." : ". Se renovar antes do fim, o prazo soma."}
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
        <p className="mt-2 text-muted-foreground">
          {status === "vence-logo" && `Está paga até ${day}. `}Se renovar agora, o novo período
          começa no fim deste.
        </p>
      </Heading>
    );
  }
  if (status === "vencida" && arena.publishedAt !== null) {
    return (
      <Heading title="Renove para voltar a receber pedidos">
        <p className="mt-2 text-muted-foreground">
          A mensalidade venceu em {day}. Sua página abre, mas não aceita pedidos novos. A agenda e
          as reservas continuam funcionando.
        </p>
      </Heading>
    );
  }
  return (
    <Heading title="Assine para publicar sua página">
      <ul className="mt-3 grid gap-1.5">
        {INCLUDED.map((item) => (
          <li key={item} className="flex items-center gap-2">
            <Check aria-hidden="true" className="size-4.5 shrink-0" /> {item}
          </li>
        ))}
      </ul>
    </Heading>
  );
}

const Heading = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div>
    <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance">{title}</h1>
    {children}
  </div>
);
