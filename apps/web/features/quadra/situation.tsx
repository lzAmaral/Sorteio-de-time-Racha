import type { Arena } from "@racha/contracts";
import { formatDate, utcToLocal } from "@racha/core";
import { Check, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export type Status = "draft" | "live" | "expired";

export function statusOf({ publishedAt, paidUntil }: Pick<Arena, "publishedAt" | "paidUntil">): Status {
  if (publishedAt === null) return "draft";
  return paidUntil !== null && paidUntil > Date.now() ? "live" : "expired";
}

/** Se a página está no ar e até quando está paga. */
export function Situation({ arena }: { arena: Arena }) {
  const status = statusOf(arena);
  return (
    <p className="flex flex-wrap items-center gap-2 text-muted-foreground">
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
