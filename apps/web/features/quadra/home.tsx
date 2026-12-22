"use client";

import type { Arena } from "@racha/contracts";
import { formatDate, utcToLocal } from "@racha/core";
import { Check, ChevronRight, Pencil, TriangleAlert } from "lucide-react";
import { cn } from "cn";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { BrandHeader } from "./brand-header";
import { PanelGate, PanelSkeleton } from "./panel";
import type { Panel } from "./panel";
import { ShareLink } from "./share-link";
import { SignOutButton } from "./sign-out";
import { pendingSteps } from "./steps";

/** Início do painel. A agenda (T07) entra aqui, e esta tela vira o resumo dela. */
export function PanelHome() {
  return (
    <PanelGate>
      {({ account, arena }) =>
        arena ? <Home account={account} arena={arena} /> : <StartSetup />
      }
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

function Home({ account, arena }: Panel & { arena: Arena }) {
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
          <Situation arena={arena} />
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

type Status = "draft" | "live" | "expired";

function statusOf({ publishedAt, paidUntil }: Arena): Status {
  if (publishedAt === null) return "draft";
  return paidUntil !== null && paidUntil > Date.now() ? "live" : "expired";
}

function Situation({ arena }: { arena: Arena }) {
  const status = statusOf(arena);
  return (
    <p className="mt-2 flex flex-wrap items-center gap-2 text-muted-foreground">
      {status === "draft" && <Badge variant="secondary">Rascunho</Badge>}
      {status === "live" && (
        <Badge variant="success">
          <Check /> No ar
        </Badge>
      )}
      {status === "expired" && (
        <Badge variant="destructive">
          <TriangleAlert /> Mensalidade vencida
        </Badge>
      )}
      {status === "live" && (
        <span className="text-sm">Pago até {formatDate(utcToLocal(arena.paidUntil!).date)}</span>
      )}
    </p>
  );
}

/** Uma coisa a fazer em cada situação. */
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
  switch (statusOf(arena)) {
    case "draft":
      return (
        <div className="grid gap-3">
          <p>Cadastro pronto. Seus clientes só veem a página depois que você publicar.</p>
          <Link href="/painel/previa" className={buttonVariants({ size: "lg" })}>
            Ver e publicar
          </Link>
        </div>
      );
    case "expired":
      return (
        <div className="grid gap-3">
          <p>Sua página abre, mas não aceita pedidos novos. Renove para voltar a receber.</p>
          <Link href="/painel/assinatura" className={buttonVariants({ size: "lg" })}>
            Renovar mensalidade
          </Link>
        </div>
      );
    case "live":
      return <ShareLink arena={arena} />;
  }
}

const PreviewLink = () => (
  <Link href="/painel/previa" className={cn(buttonVariants({ size: "lg", variant: "outline" }))}>
    Ver prévia
  </Link>
);
