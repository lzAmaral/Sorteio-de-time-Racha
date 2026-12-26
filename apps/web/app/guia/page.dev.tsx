import type { Metadata } from "next";
import { GuideDemos } from "./demos";

export const metadata: Metadata = {
  title: "Guia de peças",
  robots: { index: false, follow: false },
};

/** Os papéis de cor que as telas usam. A regra de cada um está no DESIGN.md. */
const COLORS = [
  { name: "primary", use: "Ação principal e topo", className: "bg-primary text-primary-foreground" },
  { name: "selected", use: "O que está escolhido", className: "bg-selected text-selected-foreground" },
  { name: "success", use: "Livre, confirmado, pago", className: "bg-success-bg text-success" },
  { name: "pending", use: "Esperando, com prazo", className: "bg-pending-bg text-pending" },
  { name: "destructive", use: "Problema, recusar", className: "bg-destructive-bg text-destructive" },
  { name: "muted", use: "Grupo de informação", className: "bg-muted text-muted-foreground" },
];

export default function GuidePage() {
  return (
    <div className="mx-auto w-full max-w-md bg-background px-4 pt-6">
      <h1 className="type-hero">Guia de peças</h1>
      <p className="mt-2 text-muted-foreground">
        As peças das telas do VaiTerRacha, com seus estados.
      </p>

      <section className="mt-8">
        <h2 className="type-title mb-3">Letra</h2>
        <p className="type-display">19h às 20h30</p>
        <p className="mt-1 text-muted-foreground">type-display: título da tela, horário, valor</p>
        <p className="type-title mt-4">Regras da quadra</p>
        <p className="mt-1 text-muted-foreground">type-title: seção e hora na lista</p>
        <p className="mt-4">Cancelando até 12 horas antes, o valor é devolvido.</p>
        <p className="mt-1 text-muted-foreground">Sem classe: todo o resto</p>
      </section>

      <section className="mt-8">
        <h2 className="type-title mb-3">Cores</h2>
        <ul className="grid gap-2">
          {COLORS.map(({ name, use, className }) => (
            <li key={name} className={`flex justify-between gap-3 rounded-lg px-4 py-3 ${className}`}>
              <span className="font-semibold">{use}</span>
              <span>{name}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3">
          Link no meio do texto:{" "}
          <a href="#cores" className="text-link underline underline-offset-4">
            regras de cancelamento
          </a>
          .
        </p>
      </section>

      <GuideDemos />
    </div>
  );
}
