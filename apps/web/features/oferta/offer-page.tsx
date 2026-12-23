import { formatCents } from "@racha/core";
import { Check, ChevronDown } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { PLAN_IDS, planName, PLANS, savingCents } from "@/features/assinatura/plans";
import { Support } from "@/features/assinatura/support";
import { BrandHeader } from "@/features/quadra/brand-header";
import { Demo } from "./demo";
import { OfferSeen } from "./offer-seen";
import { MONTHLY_PRICE } from "./price";
import { SellerInfo, SiteFooter } from "./site-footer";

/*
 * A página para donos de quadra. Quem chega veio de uma conversa, pelo celular: a primeira tela
 * diz o que é, quanto custa e o que fazer. O resto responde a dúvidas de quem quer ler mais.
 *
 * Sai pronta do build. JavaScript, só o da demonstração e o da contagem de visitas. Só entra
 * aqui o que o produto já faz.
 */

const INCLUDED: { title: string; body: string }[] = [
  {
    title: "Página da sua quadra",
    body: "Horários livres e preços em um link, para pôr no Instagram e mandar no WhatsApp.",
  },
  {
    title: "Agenda no celular",
    body: "Pedidos, reservas e horários vagos do dia em uma tela só.",
  },
  {
    title: "Pix direto para você",
    body: "O cliente copia o código com o valor certo e paga na sua chave.",
  },
  {
    title: "Mensalista com horário fixo",
    body: "Você cadastra uma vez, e o horário não aparece mais como livre.",
  },
  {
    title: "Sem reserva em dobro",
    body: "O mesmo horário não sai para duas pessoas.",
  },
  {
    title: "Até 5 quadras",
    body: "Todas na mesma página e na mesma agenda, pelo mesmo preço.",
  },
];

/** O que a demonstração mostra, para quem só passa o olho. Só cabe ao lado dela no computador. */
const DEMO_STEPS = [
  "O cliente escolhe o horário e pede, sem criar conta.",
  "O pedido chega no seu WhatsApp e na sua agenda.",
  "Você confere o Pix no banco e confirma com um toque.",
];

const FIRST_STEPS = [
  "Entre com a sua conta Google.",
  "Cadastre horários, preços e a chave Pix.",
  "Veja como ficou. Gostou? Pague e publique.",
];

const QUESTIONS: { question: string; answer: string }[] = [
  {
    question: "Vocês cobram comissão?",
    answer: "Não. Você paga só a mensalidade, com 10 ou com 200 reservas no mês.",
  },
  {
    question: "Quem recebe o Pix do aluguel?",
    answer:
      "Você. O cliente paga na sua chave, e o dinheiro cai direto na sua conta. Ele não passa pelo VaiTerRacha.",
  },
  {
    question: "E se mandarem comprovante falso?",
    answer:
      "O horário só é do cliente depois que você confirma. Antes disso, a tela lembra você de olhar o extrato do banco, e não o comprovante. Nós não vemos a sua conta: quem confere se o Pix caiu é você.",
  },
  {
    question: "Como fico sabendo de um pedido?",
    answer:
      "O cliente manda uma mensagem pronta para o seu WhatsApp, e o pedido fica na sua agenda com o prazo para responder. Se o prazo passar, o pedido vence e o horário volta a ficar livre.",
  },
  {
    question: "E os meus mensalistas?",
    answer:
      "Você cadastra o horário fixo, por até um ano, e ele sai da página. Ninguém consegue pedir por cima.",
  },
  {
    question: "E o cliente sem internet, ou que prefere ligar?",
    answer:
      "Atenda como sempre. Depois toque no horário livre da agenda e escreva o nome: na mesma hora ele sai da página.",
  },
  {
    question: "O cliente precisa baixar aplicativo?",
    answer:
      "Não. Ele abre o link, escolhe o horário e informa nome e celular. Também não cria conta.",
  },
  {
    question: "Posso parar quando quiser?",
    answer:
      "Pode. A mensalidade não renova sozinha e não tem multa. Quando ela vence, a página para de receber pedidos, mas a agenda e as reservas continuam. E, se mudar de ideia em até 7 dias depois de pagar, devolvemos o valor inteiro.",
  },
];

const HEADING = "text-2xl leading-tight font-semibold tracking-tight text-balance";

export function OfferPage() {
  return (
    <div className="min-h-dvh bg-background">
      <OfferSeen />
      <div className="mx-auto max-w-5xl px-4">
        <BrandHeader>
          <a href="/painel" className={buttonVariants({ variant: "ghost", className: "-mr-3" })}>
            Entrar
          </a>
        </BrandHeader>
        <main className="grid gap-14 pb-14 lg:gap-20 lg:pb-20">
          <Hero />
          <Demonstration />
          <div className="grid gap-14 lg:grid-cols-2 lg:gap-16">
            <Included />
            <Price />
          </div>
          <Questions />
          <Start />
        </main>
        <SiteFooter>
          <SellerInfo />
        </SiteFooter>
      </div>
    </div>
  );
}

const Steps = ({ steps, className }: { steps: readonly string[]; className: string }) => (
  <ol className={`gap-3 ${className}`}>
    {steps.map((step, i) => (
      <li key={step} className="flex gap-3 leading-snug">
        <span aria-hidden="true" className="w-4 shrink-0 font-semibold tabular-nums">
          {i + 1}
        </span>
        {step}
      </li>
    ))}
  </ol>
);

const BuildButton = () => (
  <a href="/painel" className={buttonVariants({ size: "lg", className: "w-full" })}>
    Montar minha página
  </a>
);

/** O que é, quanto custa e o que fazer, sem rolar a tela. */
function Hero() {
  return (
    <section className="grid gap-6 pt-3 lg:grid-cols-[1fr_20rem] lg:items-end lg:gap-16 lg:pt-10">
      <div>
        <h1 className="text-[2rem] leading-[1.1] font-semibold tracking-tight text-balance lg:text-6xl">
          Chega de responder “tem horário hoje?”
        </h1>
        <p className="mt-4 text-lg leading-snug text-pretty text-muted-foreground lg:max-w-xl lg:text-xl">
          O cliente vê os horários livres da sua quadra e pede pelo link. Você só confirma.
        </p>
      </div>
      <div className="grid gap-3">
        <p className="leading-tight">
          <span className="text-2xl font-semibold tabular-nums">{MONTHLY_PRICE} por mês</span>
          <span className="block text-muted-foreground">Sem comissão sobre as reservas</span>
        </p>
        <BuildButton />
        <p className="text-muted-foreground">Montar é grátis. Você só paga para publicar.</p>
      </div>
    </section>
  );
}

function Demonstration() {
  return (
    <section
      aria-labelledby="teste"
      className="grid gap-5 border-t pt-10 lg:grid-cols-[1fr_26rem] lg:gap-16 lg:pt-14"
    >
      <div className="lg:sticky lg:top-14 lg:self-start">
        <h2 id="teste" className={HEADING}>
          Teste agora, como se fosse seu cliente
        </h2>
        <p className="mt-2 text-lg leading-snug text-pretty text-muted-foreground lg:max-w-md">
          Escolha um horário e veja o pedido chegar na agenda do dono.
        </p>
        <Steps steps={DEMO_STEPS} className="mt-8 hidden max-w-md lg:grid" />
      </div>
      <div className="min-w-0">
        <Demo />
        <p className="mt-2 text-sm text-muted-foreground">
          Quadra, nomes e valores são inventados. Nada do que você tocar é enviado.
        </p>
      </div>
    </section>
  );
}

function Included() {
  return (
    <section aria-labelledby="incluido">
      <h2 id="incluido" className={HEADING}>
        O que está incluído
      </h2>
      <ul className="mt-5 grid gap-4">
        {INCLUDED.map(({ title, body }) => (
          <li key={title} className="flex gap-3 leading-snug">
            <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <div>
              <h3 className="font-semibold">{title}</h3>
              <p className="mt-0.5 text-muted-foreground">{body}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Price() {
  return (
    <section aria-labelledby="preco">
      <h2 id="preco" className={HEADING}>
        Quanto custa
      </h2>
      <dl className="mt-5 divide-y rounded-lg border">
        {PLAN_IDS.map((id) => (
          <div key={id} className="flex items-baseline justify-between gap-3 px-4 py-4">
            <dt className="leading-snug font-medium text-balance">
              {planName(id)}
              {savingCents(id) > 0 && (
                <span className="block font-normal text-muted-foreground">
                  {formatCents(savingCents(id), { short: true })} a menos que mês a mês
                </span>
              )}
            </dt>
            <dd className="shrink-0 text-2xl font-semibold tabular-nums">
              {formatCents(PLANS[id].amountCents, { short: true })}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 leading-snug text-muted-foreground">
        Você paga adiantado, por Pix, e não renova sozinho. Valem os{" "}
        <a href="/termos" className="text-link underline underline-offset-4">
          termos de uso
        </a>
        .
      </p>
    </section>
  );
}

function Questions() {
  return (
    <section aria-labelledby="duvidas" className="border-t pt-10 lg:grid lg:grid-cols-[1fr_2fr] lg:gap-16 lg:pt-14">
      <h2 id="duvidas" className={HEADING}>
        Dúvidas de quem tem quadra
      </h2>
      <div className="mt-3 divide-y lg:mt-0">
        {QUESTIONS.map(({ question, answer }) => (
          <details key={question} className="group">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-sm py-3 leading-snug font-medium outline-none marker:content-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              {question}
              <ChevronDown
                aria-hidden="true"
                className="size-5 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180"
              />
            </summary>
            <p className="pb-4 text-pretty text-muted-foreground lg:max-w-prose">{answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function Start() {
  return (
    <section
      aria-labelledby="comecar"
      className="grid gap-6 border-t pt-10 lg:grid-cols-[1fr_20rem] lg:items-end lg:gap-16 lg:pt-14"
    >
      <div>
        <h2 id="comecar" className={HEADING}>
          Para começar
        </h2>
        <Steps steps={FIRST_STEPS} className="mt-4 grid" />
      </div>
      <div className="grid gap-3">
        <BuildButton />
        <Support
          label="Tirar uma dúvida"
          message="Oi! Tenho uma quadra e quero saber mais sobre o VaiTerRacha."
          otherwise="Ficou com dúvida? Chame quem te apresentou o VaiTerRacha."
        />
      </div>
    </section>
  );
}
