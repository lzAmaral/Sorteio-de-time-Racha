import type { Metadata } from "next";
import { ArenaScreen } from "@/features/reserva/arena-screen";
import { PageColumn } from "@/features/reserva/page-column";
import { SITE_NAME } from "@/lib/site";

const title = `Reserve sua quadra — ${SITE_NAME}`;
const description = "Veja os horários livres e peça sua reserva pelo celular, sem criar conta.";

/**
 * O que vale quando não se sabe a quadra. Ao entregar `/q/:slug`, o Worker troca o título e a
 * descrição pelos dela (apps/api/src/arena-page.ts).
 */
export const metadata: Metadata = {
  title,
  description,
  // O endereço de verdade tem o `slug`, que o build não conhece.
  alternates: { canonical: null },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: SITE_NAME,
    title,
    description,
    // A imagem do site fala do sorteio. O símbolo sai pequeno, ao lado do nome da quadra.
    images: [{ url: "/icons/icon-512.png", width: 512, height: 512, alt: SITE_NAME }],
  },
  twitter: { card: "summary", title, description },
  robots: { index: false, follow: false },
};

/** `/q/:slug`, entregue pelo Worker. O `slug` só existe no navegador. */
export default function QuadraPage() {
  return (
    <PageColumn>
      <ArenaScreen />
    </PageColumn>
  );
}
