# ADR-0009 — Aluguel pago pelo app, na conta Mercado Pago da quadra

- **Status:** aceita em parte (25/12/2026). O dono do projeto decidiu o pagamento pelo app, a
  reserva só depois de paga, o mensal da turma e o Mercado Pago. Os itens marcados com
  *(proposta)* esperam a confirmação dele.
  Substitui o item 5 do ADR-0007 e a confirmação manual nas reservas da página pública.
- **Contexto:** hoje o cliente paga na chave Pix da quadra e o dono confere no extrato e confirma.
  O horário fixo existe, mas só o dono cria, e o app não cobra a turma.
- **Decisão:**
  1. **O dinheiro cai na conta da quadra.** Ela conecta o Mercado Pago dela (OAuth), e a cobrança é
     criada em nome dela. O valor do aluguel nunca passa por conta nossa.
  2. **Reserva da página só vale paga.** O pagamento confirma sozinho; sem pagamento, o horário
     volta a ficar livre.
  3. **Mensal da turma.** A turma escolhe dia e hora e paga o mês pelo app.
  4. Continuamos sem comissão. A mensalidade da quadra segue na AbacatePay.
  5. *(proposta)* O horário fica preso por 30 minutos: é o menor prazo que o Mercado Pago aceita
     para um Pix.
  6. *(proposta)* No mensal, uma pessoa paga 4 jogos por vez. As 4 datas seguintes ficam
     guardadas para a turma até o último jogo pago; sem renovar até lá, o horário volta para a
     página. Qualquer um com o link da turma pode renovar. "Mês" não serve de medida: ele tem 4 ou
     5 jogos, e o preço mudaria sozinho.
  7. *(proposta)* Reserva por telefone continua lançada à mão pelo dono, sem cobrança pelo app.
- **O que o Mercado Pago exige** (documentação lida em 25/12/2026):
  - e-mail de quem paga. Hoje pedimos só nome e telefone;
  - chave Pix cadastrada na conta da quadra;
  - renovar a autorização de cada quadra antes de 180 dias;
  - saldo na conta da quadra para devolver um pagamento. O prazo para devolver é de 180 dias.
- **Alternativa rejeitada:** receber na nossa conta da AbacatePay e repassar. Reembolso e
  contestação sairiam sempre do nosso saldo, mesmo depois do repasse.
- **Riscos:**
  - Pix criado com a autorização de outra conta ainda não foi testado. É o primeiro passo do
    desenvolvimento, antes de qualquer tela;
  - a documentação de split diz que não aceita transferência de outras instituições. Não usamos
    split, porque não há comissão, mas o teste precisa pagar por outro banco;
  - Pix pago depois do prazo, com o horário já de outra pessoa, precisa ser devolvido sozinho.
- **Consequências:** novo estado "esperando pagamento" na reserva, tabela para a conexão de cada
  quadra com a autorização cifrada, webhook próprio e mudança nos termos e na privacidade.
