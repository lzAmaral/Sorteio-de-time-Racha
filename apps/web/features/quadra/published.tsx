import type { Arena } from "@racha/contracts";
import { cn } from "cn";
import Link from "next/link";
import { useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ShareLink } from "./share-link";

/** A página acabou de entrar no ar: o link dela e para onde mandar. */
export function Published({
  arena,
  paidUntil,
}: {
  arena: Arena;
  /** Dia até quando está paga, para quem acabou de pagar e veio direto para cá. */
  paidUntil?: string;
}) {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <main className="grid flex-1 content-start gap-6 pt-6 pb-8">
      <div>
        <Badge variant="success">{paidUntil ? "Pagamento confirmado" : "No ar"}</Badge>
        <h1 className="mt-3 type-display">Sua página está no ar</h1>
        <p className="mt-1">Mande o link para os seus clientes e coloque no perfil do Instagram.</p>
        {paidUntil && (
          <p className="mt-1 text-muted-foreground">Mensalidade paga até {paidUntil}.</p>
        )}
      </div>
      <ShareLink arena={arena} />
      <Link href="/painel" className={cn(buttonVariants({ variant: "link" }), "justify-self-start")}>
        Ir para a agenda
      </Link>
    </main>
  );
}
