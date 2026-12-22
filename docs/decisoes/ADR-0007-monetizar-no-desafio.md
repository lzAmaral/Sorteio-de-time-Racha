# ADR-0007 — Aluguel de quadra pelo celular, com mensalidade só para a quadra

- **Status:** proposta (22/12/2026) — vale quando este documento entrar na `master`.
- **Contexto:** o dono do projeto definiu o foco: facilitar o aluguel pelo celular e cobrar
  mensalidade apenas dos donos de quadra. O Ship or Die (23/12/2026 a 21/01/2027)
  classifica pelo faturamento verificado, e o roadmap previa 60 dias de piloto grátis.
- **Decisão:**
  1. **Só a quadra paga.** Jogador e organizador nunca pagam para usar a plataforma, nem
     há comissão sobre reserva.
  2. O produto pago é **página de reserva + agenda no celular do dono**.
  3. Quem aluga não cria conta: escolhe o horário e informa nome e telefone.
  4. O dono configura tudo de graça e paga para **publicar a página**.
  5. **O aluguel não passa por nós.** O cliente paga na chave Pix da quadra e o dono
     confirma. A AbacatePay recebe só a nossa mensalidade.
  6. O sorteio continua grátis. Depois da reserva, o cliente recebe lista de presença e
     sorteio: é o que nos separa de uma agenda comum.
  7. Sem piloto grátis durante o desafio.
- **Preço (hipótese a validar na venda):** R$ 97 por mês, com opção de R$ 247 adiantados
  por 3 meses. Para R$ 1.000: 11 quadras no mensal ou 5 no trimestral.
- **Cobrança:** começa com Pix avulso por período, com aviso antes de vencer. Renovação
  automática entra quando a AbacatePay liberar assinaturas na conta.
- **Alternativas rejeitadas:** cobrar o organizador (fora do foco definido); comissão
  (afasta a quadra que já tem clientes); processar o Pix do aluguel agora (custódia,
  conciliação e reembolso).
- **Riscos:** agenda de quadra já é vendida de R$ 27 a R$ 399 por mês. A venda precisa
  se apoiar na reserva sem troca de mensagens e no racha organizado, não em "agenda".
- **Consequências:** antecipa as issues #15, #16 e #21 em versão mínima, como exceção ao
  critério de fases. A confirmação do aluguel é manual, e a tela precisa dizer isso.
