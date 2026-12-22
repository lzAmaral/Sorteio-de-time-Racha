import type { Metadata } from "next";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: `Painel da quadra — ${SITE_NAME}`,
  description: "Monte a página da sua quadra e receba pedidos de reserva pelo celular.",
  robots: { index: false, follow: false },
};

/** Coluna branca de celular. No computador, fica centralizada. */
export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-background px-4">
      {children}
    </div>
  );
}
