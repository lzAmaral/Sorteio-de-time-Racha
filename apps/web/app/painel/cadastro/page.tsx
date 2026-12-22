import { Suspense } from "react";
import { SetupFlow } from "@/features/quadra/cadastro/setup-flow";
import { PanelSkeleton } from "@/features/quadra/panel";

/** O `Suspense` é exigido por quem lê a URL em uma página estática. */
export default function SetupPage() {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <SetupFlow />
    </Suspense>
  );
}
