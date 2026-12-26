import { SorteioFlow } from "@/components/sorteio-flow";
import {
  ComoFunciona,
  PerguntasFrequentes,
} from "@/components/landing-sections";
import { structuredData } from "@/lib/site";

export default function Home() {
  return (
    <div className="mx-auto w-full max-w-md bg-background px-4">
      {/* Uma tela inteira: o que vem embaixo não aparece antes da barra com a ação. */}
      <main className="flex min-h-dvh flex-col">
        <SorteioFlow />
      </main>

      {/* Conteúdo indexável, sempre abaixo da dobra: a ferramenta é a landing. */}
      <ComoFunciona />
      <PerguntasFrequentes />

      {/* Schema.org (WebApplication + FAQPage) — renderizado no build. */}
      <script
        type="application/ld+json"
        // eslint-disable-next-line react/no-danger -- conteúdo estático nosso, sem input de usuário
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData()).replace(/</g, "\\u003c"),
        }}
      />
    </div>
  );
}
