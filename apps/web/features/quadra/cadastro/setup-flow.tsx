"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { PanelGate, usePanel } from "../panel";
import type { Panel } from "../panel";
import { isStep, STEPS } from "../steps";
import type { StepId } from "../steps";
import { ArenaStep } from "./arena-step";
import { HoursStep } from "./hours-step";
import { Overview } from "./overview";
import { PixStep } from "./pix-step";
import { PricesStep } from "./prices-step";
import { RecurringStep } from "./recurring-step";
import { RulesStep } from "./rules-step";
import type { StepProps } from "./use-step-form";

const STEP_SCREEN: Record<StepId, (props: StepProps) => React.ReactNode> = {
  quadra: ArenaStep,
  horarios: HoursStep,
  precos: PricesStep,
  mensalistas: RecurringStep,
  pix: PixStep,
  regras: RulesStep,
};

/**
 * `/painel/cadastro?passo=precos` segue os passos; `?editar=precos` muda uma coisa e volta
 * para o resumo. O passo fica na URL para o botão de voltar do celular funcionar.
 */
export function SetupFlow() {
  return <PanelGate keepWhenSignedOut>{(panel) => <Setup {...panel} />}</PanelGate>;
}

/**
 * Troca de passo sem pedir nada ao servidor: `router.push` buscaria a página de novo, e sem
 * internet travaria. `from` diz de onde veio, para "Voltar" desfazer em vez de empilhar.
 */
function goTo(search: string, from?: StepId) {
  window.history.pushState({ from }, "", `/painel/cadastro${search}`);
}

function Setup({ account, arena }: Panel) {
  const router = useRouter();
  const params = useSearchParams();
  const { setArena } = usePanel();
  const [editing, asked] = [params.get("editar"), params.get("passo")];
  const isEditing = arena !== null && isStep(editing);
  // Sem quadra criada, só existe o primeiro passo.
  const step = isEditing ? editing : arena ? (isStep(asked) ? asked : null) : "quadra";

  // Com chaves: no Chrome novo `scrollTo` devolve uma Promise, e o React a chamaria ao limpar.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step]);

  // Com o passo na URL, a tela continua nele entre criar a quadra e seguir para o próximo.
  useEffect(() => {
    if (!arena && asked !== "quadra") {
      window.history.replaceState(null, "", "/painel/cadastro?passo=quadra");
    }
  }, [arena, asked]);

  if (step === null) return <Overview arena={arena!} onEdit={(id) => goTo(`?editar=${id}`)} />;

  const index = STEPS.indexOf(step);
  const [previous, next] = [STEPS[index - 1], STEPS[index + 1]];

  function back() {
    const { from } = (window.history.state ?? {}) as { from?: StepId };
    if (from === previous || isEditing) window.history.back();
    else window.history.replaceState(null, "", `/painel/cadastro?passo=${previous}`);
  }

  const Screen = STEP_SCREEN[step];
  return (
    <Screen
      key={`${step}-${isEditing}`}
      accountId={account.id}
      arena={arena}
      setArena={setArena}
      isEditing={isEditing}
      onBack={isEditing || previous ? back : undefined}
      onDone={() => {
        if (isEditing) window.history.replaceState(null, "", "/painel/cadastro");
        else if (next) goTo(`?passo=${next}`, step);
        else router.push("/painel/previa");
      }}
    />
  );
}
