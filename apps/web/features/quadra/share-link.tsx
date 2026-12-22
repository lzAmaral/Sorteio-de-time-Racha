import type { ArenaSummary } from "@racha/contracts";
import { whatsAppShareUrl } from "@racha/core";
import { MessageCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { arenaUrl, shortUrl } from "./format";

/** O link da página, para mandar aos clientes. Só depois de publicada: antes, não abre. */
export function ShareLink({ arena }: { arena: Pick<ArenaSummary, "name" | "slug"> }) {
  const url = arenaUrl(arena.slug);
  // A origem conta nas métricas: o WhatsApp não diz de onde a visita veio.
  const message = `Reserve seu horário na ${arena.name}: ${url}?utm_source=whatsapp`;
  return (
    <div className="grid gap-3">
      <p className="rounded-lg bg-muted px-3 py-3 text-lg font-medium wrap-anywhere">{shortUrl(url)}</p>
      <a
        href={whatsAppShareUrl(message)}
        target="_blank"
        rel="noopener"
        className={buttonVariants({ variant: "whatsapp", size: "lg" })}
      >
        <MessageCircle /> Mandar no WhatsApp
      </a>
      <CopyButton size="lg" variant="outline" text={url}>
        Copiar link
      </CopyButton>
    </div>
  );
}
