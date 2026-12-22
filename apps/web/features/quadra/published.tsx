import type { Arena } from "@racha/contracts";
import { Check } from "lucide-react";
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
    <main className="flex flex-1 flex-col justify-center gap-6 pb-16">
      <div>
        {paidUntil && (
          <p className="mb-4 flex flex-wrap items-center gap-2 tabular-nums">
            <Badge variant="success">
              <Check /> Pagamento confirmado
            </Badge>
            Mensalidade paga até {paidUntil}
          </p>
        )}
        <h1 className="text-3xl leading-tight font-semibold tracking-tight">
          Sua página está no ar
        </h1>
        <p className="mt-2 text-lg text-muted-foreground">
          Mande o link para os seus clientes e coloque no perfil do Instagram.
        </p>
      </div>
      <ShareLink arena={arena} />
      <Link href="/painel" className={buttonVariants({ variant: "ghost", size: "lg" })}>
        Ir para o início
      </Link>
    </main>
  );
}
