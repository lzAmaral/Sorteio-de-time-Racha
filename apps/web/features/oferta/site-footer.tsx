import { seller, SITE_LINKS } from "@/lib/site";
import { cn } from "@/lib/utils";

/** Rodapé das páginas abertas, de borda a borda. */
export function SiteFooter({
  current,
  className,
  children,
}: {
  /** A página em que a pessoa está, que não vira link. */
  current: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <footer className={cn("-mx-4 border-t px-4 py-4", className)}>
      <nav aria-label="Outras páginas" className="flex flex-col items-start lg:flex-row lg:gap-x-8">
        {SITE_LINKS.filter(({ href }) => href !== current).map(({ href, label }) => (
          <a
            key={href}
            href={href}
            className="flex min-h-11 items-center rounded-sm font-semibold text-link underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            {label}
          </a>
        ))}
      </nav>
      {children && <div className="mt-2 text-muted-foreground">{children}</div>}
    </footer>
  );
}

/** Nome, documento, endereço e e-mail de quem vende. Não aparece enquanto faltar um deles. */
export function SellerInfo() {
  const info = seller();
  if (!info) return null;
  return (
    <address className="break-words not-italic">
      {info.name}, {info.taxId}
      <br />
      {info.address}
      <br />
      <a href={`mailto:${info.email}`} className="text-link underline underline-offset-4">
        {info.email}
      </a>
    </address>
  );
}
