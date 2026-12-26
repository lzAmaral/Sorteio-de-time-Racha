import { ChevronLeft } from "lucide-react";
import Link from "next/link";

/** Topo das telas de dentro do painel, com o nome do lugar para onde volta. */
export function BackBar({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <div className="-mx-4 flex border-b px-4">
      <Link
        href={href}
        className="-ml-1 flex h-14 min-w-0 items-center gap-1 pr-2 font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <ChevronLeft aria-hidden="true" className="size-5 shrink-0" />
        <span className="sr-only">Voltar: </span>
        <span className="truncate">{children}</span>
      </Link>
    </div>
  );
}
