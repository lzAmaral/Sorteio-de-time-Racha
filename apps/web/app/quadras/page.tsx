import type { Metadata } from "next";
import { OfferPage } from "@/features/oferta/offer-page";
import { MONTHLY_PRICE } from "@/features/oferta/price";
import { SITE_NAME } from "@/lib/site";

const title = "Receba reservas da sua quadra pelo celular";
const description =
  `O cliente vê os horários livres e pede pelo link. Você só confirma. ${MONTHLY_PRICE} por mês, sem comissão. Montar a página é grátis.`;
const image = {
  url: "/quadras/previa.png",
  width: 1200,
  height: 630,
  alt: `Chega de responder “tem horário hoje?”. ${MONTHLY_PRICE} por mês, sem comissão.`,
};

export const metadata: Metadata = {
  title: `${title} — ${SITE_NAME}`,
  description,
  keywords: null,
  alternates: { canonical: "/quadras" },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: "/quadras",
    siteName: SITE_NAME,
    title,
    description,
    images: [image],
  },
  twitter: { card: "summary_large_image", title, description, images: [image] },
};

export default function QuadrasPage() {
  return <OfferPage />;
}
