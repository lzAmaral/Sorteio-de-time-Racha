import type { Metadata } from "next";
import { GuideDemos } from "./demos";

export const metadata: Metadata = {
  title: "Guia de componentes",
  robots: { index: false, follow: false },
};

/** Os papéis de cor que as telas usam. A regra de cada um está no DESIGN.md. */
const COLORS = [
  { name: "primary", use: "Ação principal e marca", className: "bg-primary text-primary-foreground" },
  { name: "selected", use: "O que está escolhido", className: "bg-selected text-selected-foreground" },
  { name: "success", use: "Livre, confirmado, pago", className: "bg-success-bg text-success" },
  { name: "pending", use: "Esperando resposta", className: "bg-pending-bg text-pending" },
  { name: "destructive", use: "Problema, recusar", className: "bg-destructive-bg text-destructive" },
  { name: "whatsapp", use: "Só para abrir o WhatsApp", className: "bg-whatsapp text-foreground" },
  { name: "muted", use: "Fundo de apoio", className: "bg-muted text-muted-foreground" },
];

export default function GuidePage() {
  return (
    <div className="mx-auto w-full max-w-md bg-background px-4 pt-6">
      <h1 className="text-2xl font-semibold tracking-tight">Guia de componentes</h1>
      <p className="mt-1 text-muted-foreground">
        As peças das telas do VaiTerRacha, com seus estados.
      </p>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">Cores</h2>
        <ul className="grid gap-2">
          {COLORS.map(({ name, use, className }) => (
            <li
              key={name}
              className={`flex items-baseline justify-between gap-3 rounded-lg px-3 py-2.5 ${className}`}
            >
              <span className="font-semibold">{use}</span>
              <span className="text-sm">{name}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3">
          Link no meio do texto: <a href="#cores" className="text-link underline underline-offset-4">regras de cancelamento</a>.
        </p>
      </section>

      <GuideDemos />
    </div>
  );
}
