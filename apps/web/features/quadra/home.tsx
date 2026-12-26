"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AgendaScreen } from "@/features/agenda/agenda";
import { Overview } from "./cadastro/overview";
import { PanelGate, PanelSkeleton } from "./panel";

/** Início do painel: com a página publicada, é a agenda; antes, o que falta para publicar. */
export function PanelHome() {
  return (
    <PanelGate>
      {({ account, arena }) => {
        if (!arena) return <StartSetup />;
        if (arena.publishedAt === null) return <Overview arena={arena} />;
        return <AgendaScreen account={account} arena={arena} />;
      }}
    </PanelGate>
  );
}

/** Conta nova vai direto ao primeiro passo: uma tela vazia seria só mais um toque. */
function StartSetup() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/painel/cadastro");
  }, [router]);
  return <PanelSkeleton />;
}
