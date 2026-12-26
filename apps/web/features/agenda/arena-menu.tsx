import type { Account, Arena } from "@racha/contracts";
import { formatDate, utcToLocal } from "@racha/core";
import { ChevronRight, ExternalLink } from "lucide-react";
import Link from "next/link";
import { arenaUrl } from "@/features/quadra/format";
import { ShareLink } from "@/features/quadra/share-link";
import { SignOutButton } from "@/features/quadra/sign-out";
import { Situation } from "@/features/quadra/situation";
import { pendingSteps } from "@/features/quadra/steps";
import { SheetBody, SheetHeader } from "./sheet";

const ROW =
  "-mx-4 flex min-h-14 items-center gap-3 border-b border-divider px-4 py-2 transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-muted-pressed";

/** O que não é do dia a dia: o link da página, o cadastro, a mensalidade e a saída. */
export function ArenaMenu({ account, arena }: { account: Account; arena: Arena }) {
  const paidUntil = arena.paidUntil === null ? null : utcToLocal(arena.paidUntil).date;
  const links = [
    {
      href: "/painel/cadastro",
      label: "Editar cadastro",
      detail: pendingSteps(arena).length > 0 && "falta preencher",
    },
    { href: "/painel/cadastro?editar=mensalistas", label: "Horários fixos" },
    {
      href: "/painel/assinatura",
      label: "Mensalidade",
      detail: paidUntil && `${arena.paidUntil! > Date.now() ? "até" : "venceu"} ${formatDate(paidUntil)}`,
    },
  ];
  return (
    <>
      <SheetHeader>{arena.name}</SheetHeader>
      <SheetBody>
        <Situation arena={arena} />
        <div className="mt-4">
          <ShareLink arena={arena} />
        </div>
        <nav className="mt-6">
          <a href={arenaUrl(arena.slug)} target="_blank" rel="noopener" className={ROW}>
            <span className="flex-1 font-semibold">Ver minha página</span>
            <ExternalLink aria-hidden="true" className="size-5 shrink-0" />
          </a>
          {links.map(({ href, label, detail }) => (
            // `replace` tira a folha do histórico: voltar cai na agenda, e não nela.
            <Link key={href} href={href} replace className={ROW}>
              <span className="flex-1 font-semibold">{label}</span>
              {detail && <span className="text-right text-muted-foreground">{detail}</span>}
              <ChevronRight aria-hidden="true" className="size-5 shrink-0" />
            </Link>
          ))}
        </nav>
        <div className="mt-4 flex items-center gap-3">
          <p className="min-w-0 flex-1 wrap-anywhere text-muted-foreground">Conta: {account.email}</p>
          <SignOutButton />
        </div>
      </SheetBody>
    </>
  );
}
