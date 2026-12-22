"use client";

import type { Arena, BillingPlan } from "@racha/contracts";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PanelGate, PanelSkeleton } from "@/features/quadra/panel";
import { ChoosePlan } from "./choose-plan";
import { ClosedCharge } from "./closed-charge";
import { currentOrder } from "./orders";
import { Paid } from "./paid";
import { PayPix } from "./pay-pix";
import { usePurchase } from "./use-purchase";

/**
 * Mensalidade da quadra: escolher, pagar e publicar. `?publicar` vem de quem tocou em
 * "Publicar" na prévia e ainda não tinha pago.
 */
export function SubscriptionScreen() {
  return (
    <PanelGate>
      {({ arena }) => (arena ? <Subscription key={arena.id} arena={arena} /> : <GoToSetup />)}
    </PanelGate>
  );
}

/** Sem quadra, não há o que assinar. */
function GoToSetup() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/painel/cadastro");
  }, [router]);
  return <PanelSkeleton />;
}

function Subscription({ arena }: { arena: Arena }) {
  const cameToPublish = useSearchParams().has("publicar");
  const { order, purchase, paidUntil, ...payment } = usePurchase(arena);
  const [plan, setPlan] = useState<BillingPlan>(currentOrder(arena.id)?.plan ?? "mensal");

  // Paga e nunca publicada: o que falta é publicar, e não renovar.
  const [alreadyPaidUntil] = useState(() =>
    arena.publishedAt === null && (arena.paidUntil ?? 0) > Date.now() ? arena.paidUntil : null,
  );
  const confirmed = paidUntil ?? alreadyPaidUntil;
  if (confirmed !== null) {
    return <Paid arena={arena} paidUntil={confirmed} autoPublish={cameToPublish} />;
  }

  const shared = { arena, plan, onPay: () => payment.open(plan), ...payment };
  if (!order) {
    return (
      <ChoosePlan {...shared} onChange={setPlan} backTo={cameToPublish ? "/painel/previa" : "/painel"} />
    );
  }
  if (!purchase || purchase.status === "pendente") {
    return <PayPix {...shared} plan={order.plan} purchase={purchase} />;
  }
  return <ClosedCharge {...shared} plan={order.plan} purchase={purchase} />;
}
