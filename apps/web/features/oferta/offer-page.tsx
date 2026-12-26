import { formatCents } from "@racha/core";
import { Hero } from "@/components/hero";
import { QuestionList } from "@/components/question-list";
import { ActionBar } from "@/components/ui/action-bar";
import { buttonVariants } from "@/components/ui/button";
import { PLAN_IDS, planName, PLANS, savingCents } from "@/features/assinatura/plans";
import { Support } from "@/features/assinatura/support";
import { cn } from "@/lib/utils";
import { Demo } from "./demo";
import { OfferSeen } from "./offer-seen";
import { MONTHLY_PRICE } from "./price";
import { SellerInfo, SiteFooter } from "./site-footer";

/*
 * A página para donos de quadra. Quem chega veio de uma conversa, pelo celular: a primeira tela
 * diz o que é, quanto custa e o que fazer, e a demonstração vem logo depois. O resto responde a
 * dúvidas de quem quer ler mais.
 *
 * Sai pronta do build. JavaScript, só o da demonstração e o da contagem de visitas. Só entra
 * aqui o que o produto já faz.
 */

const CHANGES: { title: string; body: string }[] = [
  {
    title: "Um link com os horários livres",
    body: "Com os preços, para pôr no Instagram e mandar no WhatsApp.",
  },
  {
    title: "Reserva só vale com o seu sim",
    body: "O pedido tem prazo. Se ele passar, o horário volta a ficar livre.",
  },
  {
    title: "Pix direto para você",
    body: "O cliente copia o código com o valor certo e paga na sua chave.",
  },
  {
    title: "Agenda no seu celular",
    body: "Pedidos, reservas e horários vagos do dia em uma tela só. O mesmo horário não sai para duas pessoas.",
  },
  {
    title: "Quem liga também entra",
    body: "Você anota a reserva do telefone, e o horário sai da página na mesma hora.",
  },
  {
    title: "Mensalista com horário fixo",
    body: "Você cadastra uma vez, e o horário não aparece mais como livre.",
  },
  {
    title: "Lista de presença e sorteio dos times",
    body: "O grupo do cliente usa de graça, e a lista tem o caminho de volta para a sua página.",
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

export function OfferPage() {
  return (
    <div className="bg-background">
      <OfferSeen />
      <main>
        <Hero
          title="Chega de responder “tem horário hoje?”"
          action={
            <a href="/painel" className={buttonVariants({ variant: "court", className: "-mr-4" })}>
              Entrar
            </a>
          }
        >
          O cliente vê os horários livres da sua quadra e pede pelo link. Você só confirma.
        </Hero>
        <Demonstration />
        <Changes />
        <Price />
        <Questions />
        <Start />
      </main>
      <div className="px-4">
        <SiteFooter current="/quadras" className="mx-auto max-w-5xl max-lg:-mx-4 lg:px-0">
          <SellerInfo />
        </SiteFooter>
      </div>
      <ActionBar className="mx-0">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-3 lg:justify-end lg:gap-6">
          <p>
            <span className="type-display block leading-8 whitespace-nowrap">{MONTHLY_PRICE}</span>
            <span className="block leading-5 text-muted-foreground">por mês</span>
          </p>
          <a
            href="/painel"
            className={cn(buttonVariants({ size: "lg" }), "flex-1 px-4 lg:flex-none lg:px-6")}
          >
            Montar minha página
          </a>
        </div>
      </ActionBar>
    </div>
  );
}

/** Uma faixa da página, de borda a borda. No computador, o título fica ao lado do conteúdo. */
function Band({
  id,
  title,
  hasSmallTitle = false,
  aside,
  className,
  children,
}: {
  id: string;
  title: string;
  /** No celular, deixa o conteúdo subir para a primeira tela. */
  hasSmallTitle?: boolean;
  /** Embaixo do título. */
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={cn("px-4 py-8 lg:py-16", className)}>
      <div className="mx-auto grid max-w-5xl grid-cols-1 gap-4 lg:grid-cols-[1fr_28rem] lg:gap-16">
        <div className="lg:sticky lg:top-16 lg:self-start">
          <h2
            id={id}
            className={cn("text-balance", hasSmallTitle ? "type-title lg:type-display" : "type-display")}
          >
            {title}
          </h2>
          {aside}
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </section>
  );
}

const Steps = ({ steps, className }: { steps: readonly string[]; className?: string }) => (
  <ol className={cn("gap-3", className)}>
    {steps.map((step, i) => (
      <li key={step} className="flex gap-3">
        <span aria-hidden="true" className="w-4 shrink-0 font-semibold">
          {i + 1}
        </span>
        {step}
      </li>
    ))}
  </ol>
);

function Demonstration() {
  return (
    <Band
      id="teste"
      title="Toque como se fosse seu cliente"
      hasSmallTitle
      aside={<Steps steps={DEMO_STEPS} className="mt-6 hidden lg:grid" />}
    >
      <Demo />
      <p className="mt-3 text-muted-foreground">
        Quadra, nomes e valores são inventados. Nada do que você tocar é enviado.
      </p>
    </Band>
  );
}

function Changes() {
  return (
    <Band id="muda" title="O que muda na sua semana" className="bg-muted">
      <ul className="divide-y divide-divider">
        {CHANGES.map(({ title, body }) => (
          <li key={title} className="py-3 first:pt-0 last:pb-0">
            <h3 className="font-semibold">{title}</h3>
            <p className="text-pretty text-muted-foreground">{body}</p>
          </li>
        ))}
      </ul>
    </Band>
  );
}

function Price() {
  return (
    <Band id="preco" title="Quanto custa">
      <dl className="grid gap-2">
        {PLAN_IDS.map((id) => (
          <div
            key={id}
            className="flex min-h-14 items-center justify-between gap-3 rounded-lg border px-4 py-3"
          >
            <dt>
              <span className="type-title block">{planName(id)}</span>
              {savingCents(id) > 0 && (
                <span className="block text-muted-foreground">
                  {formatCents(savingCents(id), { short: true })} a menos que mês a mês
                </span>
              )}
            </dt>
            <dd className="type-title shrink-0">
              {formatCents(PLANS[id].amountCents, { short: true })}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-pretty">
        Sem comissão sobre as reservas. O preço vale para até 5 quadras, na mesma página e na mesma
        agenda.
      </p>
      <p className="mt-3 text-pretty text-muted-foreground">
        Montar é grátis. Você só paga para publicar: adiantado, por Pix, e não renova sozinho. Valem
        os{" "}
        <a href="/termos" className="text-link underline underline-offset-4">
          termos de uso
        </a>
        .
      </p>
    </Band>
  );
}

function Questions() {
  return (
    <Band id="duvidas" title="Dúvidas de quem tem quadra" className="border-t">
      <QuestionList questions={QUESTIONS} />
    </Band>
  );
}

function Start() {
  return (
    <Band id="comecar" title="Para começar" className="pt-0 lg:pt-0">
      <Steps steps={FIRST_STEPS} className="mb-6 grid" />
      <Support
        label="Tirar uma dúvida"
        message="Oi! Tenho uma quadra e quero saber mais sobre o VaiTerRacha."
        otherwise="Ficou com dúvida? Chame quem te apresentou o VaiTerRacha."
      />
    </Band>
  );
}
