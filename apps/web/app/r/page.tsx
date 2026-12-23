import type { Metadata } from "next";
import { RachaScreen } from "@/features/presenca/racha-screen";
import { PageColumn } from "@/features/reserva/page-column";
import { SITE_NAME } from "@/lib/site";

const title = "Você vai? Confirme sua presença";
const description = "Veja quando é o jogo e quem já confirmou. Responda na hora, sem criar conta.";

/** Igual para todas: nome de jogador não aparece na prévia do link. */
export const metadata: Metadata = {
  title: `${title} — ${SITE_NAME}`,
  description,
  alternates: { canonical: null },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: SITE_NAME,
    title,
    description,
    images: [{ url: "/icons/icon-512.png", width: 512, height: 512, alt: SITE_NAME }],
  },
  twitter: { card: "summary", title, description },
  robots: { index: false, follow: false },
};

/** `/r/:token`, entregue pelo Worker. O token só existe no navegador. */
export default function PresencaPage() {
  return (
    <PageColumn>
      <RachaScreen />
    </PageColumn>
  );
}
