import { ChevronRight } from "lucide-react";
import { QuestionList } from "@/components/question-list";
import { SiteFooter } from "@/features/oferta/site-footer";
import { FAQ, STEPS } from "@/lib/site";

/**
 * Conteúdo da landing abaixo da ferramenta (issue #7).
 *
 * São Server Components puros, sem `"use client"` e sem estado: o HTML já sai
 * pronto no build, indexável, e nenhum KB de JS é adicionado ao bundle.
 *
 * Princípio que não pode ser quebrado: a ferramenta É a landing. Tudo aqui vive
 * *depois* do `<main>`, abaixo da dobra — nada se interpõe entre o usuário e o
 * textarea de colar a lista.
 */

export function ComoFunciona() {
  return (
    <section aria-labelledby="como-funciona" className="py-8">
      <h2 id="como-funciona" className="type-title">
        Como funciona
      </h2>
      <ol className="mt-3 grid gap-4">
        {STEPS.map((step, i) => (
          <li key={step.title} className="flex gap-3">
            <span aria-hidden="true" className="w-4 shrink-0 font-semibold">
              {i + 1}
            </span>
            <div>
              <h3 className="font-semibold">{step.title}</h3>
              <p className="text-pretty text-muted-foreground">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Dúvidas do sorteio e, no fim da página, o caminho para as outras. */
export function PerguntasFrequentes() {
  return (
    <>
      <section aria-labelledby="faq" className="-mx-4 border-t px-4 py-8">
        <h2 id="faq" className="type-title mb-1">
          Perguntas frequentes
        </h2>
        <QuestionList questions={FAQ} />
        <ConviteQuadra />
      </section>
      <SiteFooter current="/">
        <p>Grátis, sem cadastro. Suas notas ficam só no seu navegador.</p>
      </SiteFooter>
    </>
  );
}

/**
 * Convite para donos de quadra, depois de tudo o que é do sorteio. É `<a>`, e não `Link`: não
 * soma JavaScript à página nem baixa a outra antes da hora no 4G de quem só quer sortear.
 */
function ConviteQuadra() {
  return (
    <a
      href="/quadras"
      className="mt-6 flex items-center gap-3 rounded-lg bg-muted p-4 transition-colors outline-none hover:bg-muted-pressed focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex-1">
        <span className="block font-semibold">Tem uma quadra para alugar?</span>
        <span className="block">Seu cliente reserva pelo celular e você só confirma.</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-5 shrink-0" />
    </a>
  );
}
