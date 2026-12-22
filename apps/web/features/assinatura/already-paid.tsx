import type { Arena, BillingPlan } from "@racha/contracts";
import { formatCents } from "@racha/core";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { planName, PLANS } from "./plans";
import { Support } from "./support";

/** "Já paguei e não mudou": confere na hora e diz o que fazer, sem pagar de novo. */
export function AlreadyPaid({
  arena,
  plan,
  onCheck,
}: {
  arena: Arena;
  plan: BillingPlan;
  /** Consulta o servidor. A falha aparece na tela que chamou. */
  onCheck: () => Promise<unknown>;
}) {
  const [isOpen, setOpen] = useState(false);
  const [isChecking, setChecking] = useState(false);
  const amount = formatCents(PLANS[plan].amountCents);

  async function check() {
    setOpen(true);
    setChecking(true);
    await onCheck();
    setChecking(false);
  }

  if (!isOpen) {
    return (
      <Button variant="link" className="mt-4 -ml-4 underline" onClick={check}>
        Já paguei e não mudou
      </Button>
    );
  }
  return (
    <section aria-live="polite" className="mt-6 grid gap-3 rounded-lg bg-muted p-4">
      <h2 className="font-semibold">
        {isChecking ? "Conferindo o pagamento…" : "O pagamento ainda não chegou"}
      </h2>
      <p>
        O normal é levar segundos. Se o banco mostra o Pix de {amount} como concluído, não pague de
        novo: o prazo é liberado quando ele chegar, mesmo com esta tela fechada.
      </p>
      <Button size="lg" variant="outline" loading={isChecking} onClick={check}>
        {isChecking ? "Conferindo…" : "Conferir de novo"}
      </Button>
      <p className="font-medium">Passou de 10 minutos?</p>
      <Support
        otherwise="Mostre o comprovante a quem te apresentou o VaiTerRacha."
        label="Mandar comprovante"
        message={`Oi! Paguei a mensalidade da ${arena.name} (${amount}, ${planName(plan)}) e ela ainda não foi liberada. Vou mandar o comprovante.`}
      />
    </section>
  );
}
