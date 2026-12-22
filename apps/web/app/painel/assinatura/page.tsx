import { Suspense } from "react";
import { SubscriptionScreen } from "@/features/assinatura/subscription";
import { PanelSkeleton } from "@/features/quadra/panel";

/** O `Suspense` é exigido por quem lê a URL em uma página estática. */
export default function SubscriptionPage() {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <SubscriptionScreen />
    </Suspense>
  );
}
