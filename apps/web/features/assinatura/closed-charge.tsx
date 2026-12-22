import type { Arena, BillingPlan, Purchase } from "@racha/contracts";
import { formatCents } from "@racha/core";
import { Button } from "@/components/ui/button";
import { AlreadyPaid } from "./already-paid";
import { formatDeadline } from "./format";
import { PayBar } from "./pay-bar";
import { PLANS } from "./plans";
import { Support } from "./support";

/** A cobrança acabou sem valer: venceu, foi cancelada ou o dinheiro voltou. */
export function ClosedCharge({
  arena,
  plan,
  purchase,
  onCheck,
  onPay,
  onChangePlan,
  isOpening,
  failure,
}: {
  arena: Arena;
  plan: BillingPlan;
  purchase: Purchase;
  onCheck: () => Promise<unknown>;
  onPay: () => void;
  onChangePlan: () => void;
  isOpening: boolean;
  failure: unknown;
}) {
  const amount = formatCents(PLANS[plan].amountCents);
  const { title, text } = explain(purchase, amount);

  return (
    <>
      <main className="flex-1 pt-16 pb-8">
        <h1 className="text-2xl leading-tight font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-lg text-muted-foreground">{text}</p>
        {purchase.status === "reembolsada" ? (
          <div className="mt-6 grid gap-3">
            <p>Não esperava por isso?</p>
            <Support
              otherwise="Fale com quem te apresentou o VaiTerRacha."
              label="Falar no WhatsApp"
              message={`Oi! O Pix da mensalidade da ${arena.name} (${amount}) foi devolvido e quero entender o motivo.`}
            />
          </div>
        ) : (
          <AlreadyPaid arena={arena} plan={plan} onCheck={onCheck} />
        )}
      </main>
      <PayBar
        arena={arena}
        plan={plan}
        label={`Gerar outro Pix de ${amount}`}
        isOpening={isOpening}
        failure={failure}
        onPay={onPay}
      >
        <Button size="lg" variant="ghost" className="w-full" disabled={isOpening} onClick={onChangePlan}>
          Trocar de plano
        </Button>
      </PayBar>
    </>
  );
}

function explain({ status, expiresAt }: Purchase, amount: string) {
  switch (status) {
    case "reembolsada":
      return {
        title: "O pagamento foi devolvido",
        text: `Os ${amount} voltaram para a conta que fez o Pix, e esse período saiu da mensalidade.`,
      };
    case "cancelada":
      return {
        title: "Este Pix foi cancelado",
        text: "O código dele não vale mais. Gere outro para continuar.",
      };
    default:
      return {
        title: "O prazo deste Pix acabou",
        text: `O código valia até ${formatDeadline(expiresAt ?? 0, Date.now())} e não recebemos o pagamento. Gere outro para continuar.`,
      };
  }
}
