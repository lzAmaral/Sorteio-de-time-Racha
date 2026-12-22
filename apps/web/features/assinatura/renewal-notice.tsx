import type { ArenaSummary } from "@racha/contracts";
import { subscriptionStatus } from "@racha/core";
import { cn } from "cn";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { formatDay, formatDaysLeft } from "./format";

/**
 * Aviso de renovação para o painel: `<RenewalNotice arena={arena} />`. Aparece nos últimos 7
 * dias e depois de vencer; fora disso, e antes da primeira publicação, não mostra nada.
 */
export function RenewalNotice({
  arena: { publishedAt, paidUntil },
}: {
  arena: Pick<ArenaSummary, "publishedAt" | "paidUntil">;
}) {
  const { status, daysLeft } = subscriptionStatus(paidUntil, Date.now());
  if (publishedAt === null || (status !== "vence-logo" && status !== "vencida")) return null;
  const isOver = status === "vencida";
  return (
    <Alert variant={isOver ? "destructive" : "default"}>
      <p className="font-semibold">
        {isOver
          ? `A mensalidade venceu em ${formatDay(paidUntil!)}`
          : `A mensalidade vence ${formatDaysLeft(daysLeft)}`}
      </p>
      <p className="mt-0.5">
        {isOver
          ? "Sua página não aceita pedidos novos. A agenda e as reservas continuam funcionando."
          : "Renovar agora soma ao prazo que você já tem."}
      </p>
      <Link
        href="/painel/assinatura"
        className={cn(buttonVariants({ variant: "outline" }), "mt-3 text-foreground")}
      >
        Renovar mensalidade
      </Link>
    </Alert>
  );
}
