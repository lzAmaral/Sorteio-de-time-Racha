import type { Metadata } from "next";
import { Support } from "@/features/assinatura/support";
import { BrandHeader } from "@/features/quadra/brand-header";
import { LEGAL_UPDATED_AT, seller, SITE_NAME } from "@/lib/site";
import { SellerInfo, SiteFooter } from "./site-footer";

/** Termos e privacidade: coluna de leitura, com o resumo antes do texto inteiro. */
export function LegalPage({
  title,
  summary,
  children,
}: {
  title: string;
  summary: readonly string[];
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-background">
      <div className="mx-auto max-w-2xl px-4">
        <BrandHeader />
        <main className="pt-3 pb-12">
          <h1 className="text-3xl leading-tight font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 text-muted-foreground tabular-nums">
            Vale desde {LEGAL_UPDATED_AT.split("-").reverse().join("/")}
          </p>
          <section aria-labelledby="resumo" className="mt-6 rounded-lg bg-muted px-4 py-4">
            <h2 id="resumo" className="font-semibold">
              Em resumo
            </h2>
            <ul className="mt-2 grid gap-2 leading-snug">
              {summary.map((item) => (
                <Item key={item}>{item}</Item>
              ))}
            </ul>
          </section>
          {children}
        </main>
        <SiteFooter />
      </div>
    </div>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10 grid gap-3">
      <h2 className="text-xl leading-tight font-semibold tracking-tight">{title}</h2>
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
