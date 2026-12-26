import type { Metadata } from "next";
import { buttonVariants } from "@/components/ui/button";
import { Support } from "@/features/assinatura/support";
import { LEGAL_UPDATED_AT, seller, SITE_NAME } from "@/lib/site";
import { cn } from "@/lib/utils";
import { SellerInfo, SiteFooter } from "./site-footer";

const PAGES = [
  { path: "/termos", label: "Termos de uso" },
  { path: "/privacidade", label: "Privacidade" },
] as const;

/** Termos e privacidade: coluna de leitura, com o resumo antes do texto inteiro. */
export function LegalPage({
  path,
  title,
  summary,
  children,
}: {
  path: (typeof PAGES)[number]["path"];
  title: string;
  summary: readonly string[];
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto min-h-dvh max-w-2xl bg-background px-4">
      <header className="-mx-4 flex h-14 items-center border-b px-4">
        <p className="font-semibold">{SITE_NAME}</p>
      </header>
      <nav aria-label="Regras do site" className="grid grid-cols-2 gap-2 pt-4">
        {PAGES.map((page) => (
          <a
            key={page.path}
            href={page.path}
            aria-current={page.path === path ? "page" : undefined}
            className={cn(buttonVariants({ variant: page.path === path ? "selected" : "outline" }))}
          >
            {page.label}
          </a>
        ))}
      </nav>
      {/* O número das seções vem do CSS: nenhuma precisa ser renumerada à mão. */}
      <main className="pt-6 pb-8 [counter-reset:secao]">
        <h1 className="type-display">{title}</h1>
        <p className="text-muted-foreground">
          Vale desde {LEGAL_UPDATED_AT.split("-").reverse().join("/")}
        </p>
        <section aria-labelledby="resumo" className="mt-6 rounded-lg bg-muted p-4">
          <h2 id="resumo" className="type-title">
            Em resumo
          </h2>
          <ul className="mt-2 grid gap-3">
            {summary.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
        {children}
      </main>
      <SiteFooter current={path} />
    </div>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8 grid gap-3 [counter-increment:secao]">
      <h2 className="type-title before:content-[counter(secao)_'._']">{title}</h2>
      {children}
    </section>
  );
}

export const List = ({ children }: { children: React.ReactNode }) => (
  <ul className="grid gap-2">{children}</ul>
);

export const Item = ({ children }: { children: React.ReactNode }) => (
  <li className="flex gap-2.5">
    <span aria-hidden="true">•</span>
    <span className="min-w-0">{children}</span>
  </li>
);

/** Com quem falar. Sem o WhatsApp e sem os dados de quem vende, aponta quem existe hoje. */
export function Help({ message }: { message: string }) {
  return (
    <>
      <Support
        label="Falar no WhatsApp"
        message={message}
        otherwise={seller() ? "Escreva para o e-mail abaixo." : "Fale com quem te apresentou o VaiTerRacha."}
      />
      <SellerInfo />
    </>
  );
}

/** A prévia do site fala do sorteio. Aqui vai só a marca, pequena, como na página da quadra. */
export function legalMetadata(path: string, title: string, description: string): Metadata {
  return {
    title: `${title} — ${SITE_NAME}`,
    description,
    keywords: null,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      locale: "pt_BR",
      url: path,
      siteName: SITE_NAME,
      title: `${title} — ${SITE_NAME}`,
      description,
      images: [{ url: "/icons/icon-512.png", width: 512, height: 512, alt: SITE_NAME }],
    },
    twitter: { card: "summary", title: `${title} — ${SITE_NAME}`, description },
  };
}
