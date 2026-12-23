import { seller, SITE_LINKS } from "@/lib/site";

const LINK =
  "flex min-h-11 items-center rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";

/** Rodapé das páginas abertas. Quem vende vem de fora: nas páginas legais já está em "Ajuda". */
export function SiteFooter({ children }: { children?: React.ReactNode }) {
  return (
    <footer className="grid gap-3 border-t py-6 text-muted-foreground">
      <nav aria-label="Outras páginas" className="flex flex-wrap gap-x-6">
        {SITE_LINKS.map(({ href, label }) => (
          <a key={href} href={href} className={LINK}>
            {label}
          </a>
        ))}
      </nav>
      {children}
    </footer>
  );
}

/** Nome, documento, endereço e e-mail de quem vende. Não aparece enquanto faltar um deles. */
export function SellerInfo() {
  const info = seller();
  if (!info) return null;
  return (
    <address className="leading-snug text-pretty not-italic">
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
