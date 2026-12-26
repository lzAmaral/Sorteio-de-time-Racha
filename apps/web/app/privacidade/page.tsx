import { Help, Item, legalMetadata, LegalPage, List, Section } from "@/features/oferta/legal-page";

export const metadata = legalMetadata(
  "/privacidade",
  "Privacidade",
  "Que dados cada tela pede, para onde eles vão, quem mais recebe e como pedir para apagar.",
);

const SUMMARY = [
  "No sorteio, a lista e as notas ficam só no seu aparelho.",
  "Na reserva, seu nome e seu celular vão para a quadra que você escolheu.",
  "Não vendemos dados, não mostramos anúncio e não usamos rastreador de outra empresa.",
  "Nada é apagado sozinho. Se quiser apagar, é preciso pedir.",
];

/**
 * Cada frase foi conferida no código: telas, `packages/db/src/schema` e módulos da API. Tela que
 * passar a pedir ou guardar outro dado muda este texto e `LEGAL_UPDATED_AT` (`lib/site.ts`).
 */
export default function PrivacidadePage() {
  return (
    <LegalPage path="/privacidade" title="Privacidade" summary={SUMMARY}>
      <Section title="Se você sorteia times">
        <p>
          O sorteio acontece no seu aparelho. Ele guarda ali a nota que você deu para cada nome e a
          última configuração, para a próxima vez. A lista que você cola também fica no
          aparelho, mas só até você apagar o texto ou fechar a aba.
        </p>
        <p>
          Nada disso é enviado para nós. O resultado só sai do aparelho quando você copia ou
          compartilha, e as notas nunca vão junto.
        </p>
      </Section>

      <Section title="Se você reserva uma quadra">
        <p>
          Pedimos seu <strong>nome</strong> e seu <strong>celular com DDD</strong>. Eles ficam
          guardados com o pedido (quadra, horário, valor e situação) para a quadra saber quem pediu e
          falar com você.
        </p>
        <List>
          <Item>No site, só a quadra vê seu nome e seu celular, na agenda dela.</Item>
          <Item>
            Quem abre o link da reserva vê a quadra, o horário e o valor. Não vê seu nome nem seu
            celular, mas consegue cancelar e editar a lista de presença.
          </Item>
          <Item>
            A mensagem pronta para o WhatsApp da quadra leva só a quadra, o horário e o valor. O
            WhatsApp mostra a ela o seu número, como em qualquer conversa.
          </Item>
          <Item>
            Seu aparelho também guarda seu nome, seu celular e o link das suas reservas, para facilitar
            a próxima. Na tela do pedido há um botão para apagar o nome e o celular dele. Isso não
            apaga o pedido que já foi enviado.
          </Item>
        </List>
        <p>
          A quadra também pode anotar na agenda a reserva de quem ligou ou é mensalista, com nome,
          celular e uma observação.
        </p>
      </Section>

      <Section title="Se você confirma presença em um racha">
        <p>
          Guardamos o nome que você escrever, se vai ou não, se é goleiro e um código criado no seu
          aparelho, que serve para você mudar a própria resposta. Quem tem o link do grupo vê o nome de
          quem confirmou.
        </p>
        <p>
          Quem reservou a quadra pode tirar nomes da lista. A resposta de quem sai é apagada, e a pessoa
          pode confirmar de novo.
        </p>
      </Section>

      <Section title="Se você tem uma quadra">
        <List>
          <Item>
            <strong>Conta:</strong> você entra com o Google, que nos passa seu nome, seu e-mail e sua
            foto. Não recebemos sua senha nem guardamos acesso à sua conta Google.
          </Item>
          <Item>
            <strong>Cadastro:</strong> nome da quadra, WhatsApp, cidade, endereço, horários, preços,
            regras, chave Pix e nome de quem recebe.
          </Item>
          <Item>
            <strong>O que é público:</strong> nome, cidade, endereço, horários livres, preços e regras.
            O WhatsApp e o Pix da quadra só aparecem para quem fez um pedido.
          </Item>
          <Item>
            <strong>Mensalidade:</strong> guardamos o plano, o valor, a data, a situação e o código da
            cobrança. O aviso de pagamento que recebemos traz dados de quem pagou, mas não os
            guardamos.
          </Item>
        </List>
        <p>
          Usamos cookies só para manter você na sua conta. A entrada vale por 30 dias sem uso. O que
          você digita no cadastro fica no aparelho até ser salvo e some quando você sai da conta.
        </p>
      </Section>

      <Section title="Contagem de visitas e endereço de internet">
        <p>
          Contamos quantas vezes a página para donos de quadra foi aberta e se a visita veio do
          WhatsApp, do Instagram, do Google ou de outro lugar. Também contamos cadastros, pagamentos e
          reservas de cada quadra. Essa contagem não tem nome, telefone nem nada que identifique o seu
          aparelho.
        </p>
        <p>
          O endereço de internet (IP) é usado na hora, para barrar quem dispara pedidos em série. Nós
          não o gravamos.
        </p>
      </Section>

      <Section title="Quem mais recebe dados">
        <List>
          <Item>
            <strong>A quadra:</strong> nome e celular de quem reserva nela.
          </Item>
          <Item>
            <strong>Cloudflare:</strong> mantém o site e o banco de dados no ar. Por isso, tudo o que é
            guardado fica nos servidores dela, e o IP de quem visita passa por lá.
          </Item>
          <Item>
            <strong>Google:</strong> só quando o dono da quadra entra na conta.
          </Item>
          <Item>
            <strong>AbacatePay:</strong> só na mensalidade. Enviamos o plano, o valor e um número da
            compra. Quem paga informa os próprios dados ao banco e a ela.
          </Item>
          <Item>
            <strong>WhatsApp:</strong> só quando você toca em um botão que abre o WhatsApp.
          </Item>
        </List>
        <p>O banco de dados fica fora do Brasil, na América do Norte.</p>
      </Section>

      <Section title="Por quanto tempo guardamos">
        <p>
          Hoje nada é apagado sozinho. Pedidos, reservas, listas de presença, cadastros e pagamentos
          ficam guardados até alguém pedir para apagar. Isso inclui a quadra que deixou de pagar: os
          dados continuam lá, caso ela queira voltar.
        </p>
        <p>
          O que for apagado some do site na hora, mas ainda pode ficar algumas semanas nas cópias de
          segurança.
        </p>
      </Section>

      <Section title="Seus direitos">
        <p>
          Pela Lei Geral de Proteção de Dados (LGPD), você pode pedir para saber o que temos sobre
          você, receber uma cópia, corrigir ou apagar. Podemos ter que manter alguns registros, como os
          de pagamento, quando a lei mandar.
        </p>
        <p>
          O dono corrige os dados da quadra no painel. Para o resto ainda não há botão no site: você
          pede, e uma pessoa atende.
        </p>
        <p>
          Nas reservas, quem decide o que fazer com os dados é a quadra, e nós guardamos para ela. Na
          conta do dono e na mensalidade, quem decide somos nós. Você também pode reclamar à Autoridade
          Nacional de Proteção de Dados (ANPD).
        </p>
      </Section>

      <Section title="Como pedir">
        <p>Se for sobre uma reserva, você também pode falar com a quadra. O nosso contato é este:</p>
        <Help message="Oi! Quero falar sobre os meus dados no VaiTerRacha." />
      </Section>
    </LegalPage>
  );
}
