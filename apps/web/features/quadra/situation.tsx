import type { Arena } from "@racha/contracts";
import { formatDate, utcToLocal } from "@racha/core";
import { Badge } from "@/components/ui/badge";

/** Se a página publicada está no ar e até quando está paga. */
export function Situation({ arena: { paidUntil } }: { arena: Pick<Arena, "paidUntil"> }) {
  const isLive = paidUntil !== null && paidUntil > Date.now();
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-muted-foreground">
      <Badge variant={isLive ? "success" : "destructive"}>
        {isLive ? "No ar" : "Mensalidade vencida"}
      </Badge>
      {isLive && `Pago até ${formatDate(utcToLocal(paidUntil).date)}`}
    </p>
  );
}
