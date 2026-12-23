import type { Metadata } from "next";
import { BookingScreen } from "@/features/reserva/booking-screen";
import { PageColumn } from "@/features/reserva/page-column";
import { SITE_NAME } from "@/lib/site";

const title = `Sua reserva — ${SITE_NAME}`;
const description = "Acompanhe seu pedido de reserva.";

/** Igual para todas: o link é secreto, então a prévia não conta nada sobre a reserva. */
export const metadata: Metadata = {
  title,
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

/** `/reserva/:token`, entregue pelo Worker. O token só existe no navegador. */
export default function ReservaPage() {
  return (
    <PageColumn>
      <BookingScreen />
    </PageColumn>
  );
}
