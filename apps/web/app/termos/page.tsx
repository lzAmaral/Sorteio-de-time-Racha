import { formatCents } from "@racha/core";
import { PLANS } from "@/features/assinatura/plans";
import { Help, Item, legalMetadata, LegalPage, List, Section } from "@/features/oferta/legal-page";

export const metadata = legalMetadata(
  "/termos",
  "Termos de uso",
  "Como funcionam o sorteio, a reserva e a mensalidade da quadra, e como cancelar e receber de volta.",
);

const price = (plan: keyof typeof PLANS) => formatCents(PLANS[plan].amountCents, { short: true });

const SUMMARY = [
  "O sorteio de times é grátis.",
  "Quem reserva paga direto para a quadra. O dinheiro do aluguel não passa pelo VaiTerRacha.",
  "A quadra paga uma mensalidade para receber pedidos pela página. Ela não renova sozinha.",
  "Se você assinar e mudar de ideia em até 7 dias, devolvemos o valor inteiro.",
];

/**
 * Cada frase descreve o que o sistema faz hoje. Mudou a cobrança, o vencimento ou o
 * cancelamento? Mude aqui e em `LEGAL_UPDATED_AT` (`lib/site.ts`).
 */
export default function TermosPage() {
  return (
    <LegalPage path="/termos" title="Termos de uso" summary={SUMMARY}>
      <Section title="O que é o VaiTerRacha">
        <p>
          É um site com três partes: o sorteio de times, a página em que o cliente pede um horário e a
          agenda em que a quadra responde. Ao usar o site, você concorda com estes termos.
        </p>
      </Section>

      <Section title="Se você vai reservar uma quadra">
        <List>
          <Item>
            <strong>Pedido não é reserva.</strong> O horário só é seu depois que a quadra confirma. Se
            ela não responder até o prazo que aparece na tela, o pedido vence.
          </Item>
          <Item>
            <strong>O aluguel é entre você e a quadra.</strong> Ela define o preço, os horários e a
            regra de cancelamento, que aparece antes de você enviar o pedido.
          </Item>
          <Item>
            <strong>O pagamento vai direto para a quadra.</strong> Confira o nome de quem recebe antes
            de fazer o Pix.
          </Item>
          <Item>
            <strong>Você pode cancelar pelo link da reserva</strong> até a hora do jogo. Se já pagou,
            combine a devolução com a quadra: o dinheiro está com ela.
          </Item>
          <Item>
            <strong>Guarde o link da reserva.</strong> Quem abre esse link também consegue cancelar.
          </Item>
        </List>
      </Section>

      <Section title="Se você tem uma quadra">
        <p>
          Cadastrar a quadra e ver como a página fica é grátis. Para publicar e receber pedidos, você
          paga a mensalidade.
        </p>
        <List>
          <Item>
            <strong>Preço:</strong> {price("mensal")} por 1 mês ou {price("trimestral")} por 3 meses,
            pagos adiantado, por Pix. Vale para uma página com até 5 quadras. Não cobramos comissão.
          </Item>
          <Item>
            <strong>Prazo:</strong> começa quando o pagamento é confirmado. Se você renovar antes do
            fim, o novo período começa quando o atual acaba.
          </Item>
          <Item>
            <strong>Renovação:</strong> nada é cobrado sozinho. O painel avisa nos últimos 7 dias, e
            você paga de novo se quiser continuar.
          </Item>
          <Item>
            <strong>Quando vence:</strong> a página continua abrindo, mas não aceita pedidos novos. A
            agenda e as reservas que você já tem continuam funcionando.
          </Item>
          <Item>
            <strong>Mudança de preço:</strong> não mexe no período que você já pagou.
          </Item>
        </List>
      </Section>

      <Section title="Cancelar a mensalidade e receber de volta">
        <p>Para parar, é só não renovar. Não há multa.</p>
        <p>
          <strong>Você tem 7 dias para desistir.</strong> Conte a partir do pagamento. Não precisa
          explicar o motivo: devolvemos o valor inteiro, e o período devolvido deixa de valer. É o
          direito de arrependimento do Código de Defesa do Consumidor.
        </p>
        <p>
          <strong>Depois dos 7 dias,</strong> o período pago vale até o fim, e não devolvemos o tempo
          que faltar. Isso não vale se o serviço falhar ou não entregar o que está aqui: nesse caso,
          você tem os direitos que a lei garante, inclusive o de receber de volta.
        </p>
        <p>
          O pedido de devolução é feito falando com a gente, no contato do fim desta página. Quem
          processa a devolução é a AbacatePay, a empresa que recebe a mensalidade.
        </p>
      </Section>

      <Section title="O que é responsabilidade da quadra">
        <List>
          <Item>Cadastrar só a quadra que você administra, com preço, horário e chave Pix certos.</Item>
          <Item>Cumprir as reservas que confirmou e devolver ao cliente o que for devido.</Item>
          <Item>
            Conferir no banco se o Pix do aluguel caiu. Nós não vemos a sua conta e não confirmamos
            pagamento.
          </Item>
          <Item>Usar o nome e o telefone dos clientes só para cuidar das reservas.</Item>
        </List>
      </Section>

      <Section title="O que não pode">
        <List>
          <Item>Fazer pedido falso ou usar o nome ou o telefone de outra pessoa.</Item>
          <Item>Publicar uma quadra que não é sua ou cobrar por horário que não existe.</Item>
          <Item>Tentar invadir, derrubar ou encher o site de pedidos automáticos.</Item>
          <Item>Usar o site para golpe, ofensa ou qualquer coisa proibida por lei.</Item>
        </List>
        <p>Nesses casos, podemos recusar o pedido ou tirar a página do ar.</p>
      </Section>

      <Section title="O que pode falhar">
        <p>
          O site pode ficar fora do ar por manutenção, por falta de internet ou por problema em um
          serviço que usamos. Depois da primeira visita, o sorteio funciona sem internet. Os pedidos e a
          agenda precisam dela.
        </p>
        <p>
          Respondemos pelo nosso serviço. O estado da quadra, o jogo e o que cliente e quadra combinam
          entre si são responsabilidade deles.
        </p>
        <p>Nada nestes termos tira um direito que a lei te dá.</p>
      </Section>

      <Section title="Se estes termos mudarem">
        <p>
          A data do começo da página muda junto. O período que você já pagou segue as regras do dia do
          pagamento.
        </p>
      </Section>

      <Section title="Ajuda">
        <p>Sobre uma reserva, fale com a quadra: o link da reserva tem o WhatsApp dela.</p>
        <p>Sobre a mensalidade ou o site, o contato é este:</p>
        <Help message="Oi! Preciso de ajuda com o VaiTerRacha." />
      </Section>
    </LegalPage>
  );
}
