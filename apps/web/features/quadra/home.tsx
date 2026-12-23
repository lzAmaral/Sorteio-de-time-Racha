"use client";

import type { Arena } from "@racha/contracts";
import { ChevronRight, Pencil } from "lucide-react";
import { cn } from "cn";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { buttonVariants } from "@/components/ui/button";
import { AgendaScreen } from "@/features/agenda/agenda";
import { BrandHeader } from "./brand-header";
import { PanelGate, PanelSkeleton } from "./panel";
import type { Panel } from "./panel";
import { SignOutButton } from "./sign-out";
import { Situation } from "./situation";
import { pendingSteps } from "./steps";

/** Início do painel: com a página publicada, é a agenda; antes, o que falta para publicar. */
export function PanelHome() {
  return (
    <PanelGate>
      {({ account, arena }) => {
        if (!arena) return <StartSetup />;
        if (arena.publishedAt === null) return <DraftHome account={account} arena={arena} />;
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

function DraftHome({ account, arena }: Panel & { arena: Arena }) {
  return (
    <>
      <BrandHeader>
        <SignOutButton />
      </BrandHeader>
      <main className="flex flex-1 flex-col gap-6 pt-2 pb-8">
        <div>
          <h1 className="text-2xl leading-tight font-semibold tracking-tight break-words">
            {arena.name}
          </h1>
          <div className="mt-2">
            <Situation arena={arena} />
          </div>
        </div>
        <NextAction arena={arena} />
        <nav className="-mx-4 border-y">
          <Link
            href="/painel/cadastro"
            className="flex min-h-14 items-center gap-3 px-4 transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <Pencil aria-hidden="true" className="size-5 text-muted-foreground" />
            <span className="flex-1 font-medium">Editar cadastro</span>
            <ChevronRight aria-hidden="true" className="size-5 text-muted-foreground" />
          </Link>
        </nav>
        <p className="mt-auto text-center text-sm break-words text-muted-foreground">
          Conta: {account.email}
        </p>
      </main>
    </>
  );
}

/** O que falta: terminar de preencher ou publicar. */
function NextAction({ arena }: { arena: Arena }) {
  const [pending] = pendingSteps(arena);
  if (pending) {
    return (
      <div className="grid gap-3">
        <p>Falta pouco para a sua página ficar pronta. O que você já preencheu está salvo.</p>
        <Link
          href={`/painel/cadastro?passo=${pending}`}
          className={buttonVariants({ size: "lg" })}
        >
          Continuar cadastro
        </Link>
        {arena.courts.length > 0 && <PreviewLink />}
      </div>
    );
  }
  return (
    <div className="grid gap-3">
      <p>Cadastro pronto. Seus clientes só veem a página depois que você publicar.</p>
      <Link href="/painel/previa" className={buttonVariants({ size: "lg" })}>
        Ver e publicar
      </Link>
    </div>
  );
}

const PreviewLink = () => (
  <Link href="/painel/previa" className={cn(buttonVariants({ size: "lg", variant: "outline" }))}>
    Ver prévia
  </Link>
);
