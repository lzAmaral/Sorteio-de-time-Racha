import type { Arena, BillingPlan, Purchase } from "@racha/contracts";
import { formatCents } from "@racha/core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BackBar } from "@/features/quadra/back-bar";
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
  backTo,
}: {
  arena: Arena;
  plan: BillingPlan;
  purchase: Purchase;
  onCheck: () => Promise<unknown>;
  onPay: () => void;
  onChangePlan: () => void;
  isOpening: boolean;
  failure: unknown;
  backTo: string;
}) {
  const amount = formatCents(PLANS[plan].amountCents);
  const { situation, title, text } = explain(purchase, amount);
  const isRefund = purchase.status === "reembolsada";

  return (
    <>
      <BackBar href={backTo}>{arena.name}</BackBar>
      <main className="grid flex-1 content-start gap-6 pt-6 pb-8">
        <div>
          <Badge variant={isRefund ? "success" : "destructive"}>{situation}</Badge>
          <h1 className="mt-3 type-display">{title}</h1>
          <p className="mt-1">{text}</p>
        </div>
        {isRefund && (
          <div className="grid gap-3">
            <p>Não esperava por isso?</p>
            <Support
              otherwise="Fale com quem te apresentou o VaiTerRacha."
              label="Falar no WhatsApp"
              message={`Oi! O Pix da mensalidade da ${arena.name} (${amount}) foi devolvido e quero entender o motivo.`}
            />
          </div>
        )}
        <div className="grid justify-items-start gap-4">
          {!isRefund && <AlreadyPaid arena={arena} plan={plan} onCheck={onCheck} />}
          <Button variant="link" disabled={isOpening} onClick={onChangePlan}>
            Trocar de plano
          </Button>
        </div>
      </main>
      <PayBar
        arena={arena}
        plan={plan}
        label={`Gerar outro Pix de ${amount}`}
        isOpening={isOpening}
        failure={failure}
        onPay={onPay}
      />
    </>
  );
}

function explain({ status, expiresAt }: Purchase, amount: string) {
  switch (status) {
    case "reembolsada":
      return {
        situation: "Dinheiro devolvido",
        title: "Esse período saiu da mensalidade",
        text: `Os ${amount} voltaram para a conta que fez o Pix.`,
      };
    case "cancelada":
      return {
        situation: "Pix cancelado",
        title: "Este código não vale mais",
        text: "Gere outro para continuar.",
      };
    default:
      return {
        situation: "Não foi pago a tempo",
        title: "O prazo deste Pix acabou",
        text: `O código valia até ${formatDeadline(expiresAt ?? 0, Date.now())} e não recebemos o pagamento. Gere outro para continuar.`,
      };
  }
}
