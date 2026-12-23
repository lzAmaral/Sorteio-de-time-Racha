# Venda para donos de quadra

Meta do desafio: **R$ 1.000 até 21/01, 23h59.** São 5 quadras no plano de 3 meses (R$ 247) ou 11 no
mensal (R$ 97).

A [pesquisa](pesquisa/03-dor-do-mercado.md) encontrou um relato de cerca de 70 contatos frios sem
nenhuma reunião. Então comece por onde você já é conhecido: a quadra em que joga, as dos amigos e as
que donos conhecidos indicarem. **Venda pessoalmente**; mensagem serve só para marcar a visita.

## Antes da visita

- Vá em horário vazio, como o meio da tarde. À noite o dono está atendendo.
- Abra `/quadras` no seu celular e faça a demonstração uma vez. Ela não precisa de conta.
- Olhe o Instagram ou o Google da quadra: endereço, horários e quantas quadras tem.
- Confira no **seu** celular se o login e o Pix da mensalidade estão funcionando.

## A visita, em 10 minutos

**1. Pergunte antes de mostrar (3 min).** Anote as respostas com as palavras do dono.

- Me mostra suas últimas cinco reservas: quantas mensagens cada uma levou?
- Na última semana, quem desistiu porque você demorou a responder?
- Quais horários ficaram vazios na semana passada?
- Já usou algum sistema? Por que parou?

**2. Mostre a dor que ele contou (1 min).**

> "Seu cliente vê o horário livre e pede pelo link. Você só confirma, sem ficar respondendo 'tem
> vaga hoje?'."

Se ele não reclamou das mensagens, não insista nelas. Fale do horário vazio: o botão "copiar
horários livres" monta o texto para mandar nos grupos.

**3. Faça com a quadra dele (4 min).** No celular **dele**, entre com a conta Google dele e
cadastre uma quadra, com um preço e o funcionamento de hoje. Abra a prévia e mostre a página com o
nome da quadra.

Depois que ele pagar, faça a primeira reserva de verdade: peça um horário pelo seu celular e deixe
**ele** confirmar no dele. É o momento em que ele entende o produto.

**4. Peça a decisão (2 min).**

> "Custa R$ 97 por mês, sem comissão, ou R$ 247 por três meses. Se não gostar em 7 dias, devolvo
> tudo. Quer começar hoje?"

Fique em silêncio até ele responder. Pagou, não vá embora: cadastre os mensalistas, publique a
página e ponha o link no Instagram e na mensagem automática do WhatsApp dele. Sem isso, nenhum
cliente chega, e ele não renova.

## Respostas honestas

| Ele diz | Responda |
|---|---|
| "O WhatsApp já resolve." | "Você continua nele. O cliente só chega com o horário escolhido, em vez de perguntar." |
| "Está caro." | "Quanto custa uma hora aqui? Uma hora a mais alugada no mês quase paga ou já paga." Compare com o preço dele, sem inventar número. |
| "Meu cliente não vai usar." | "Ele não baixa nada nem cria conta. E quem ligar você lança na agenda, com um toque." |
| "E se mandarem comprovante falso?" | "O horário só é do cliente quando você confirma. Confira o Pix no extrato, não no comprovante." |
| "Quero testar de graça." | "Montar a página e ver a prévia é grátis. Para receber pedidos, você paga e tem 7 dias para pedir tudo de volta." |
| "Já tive sistema e parei." | "O que te fez parar?" Anote. Se for algo que não resolvemos, diga. |
| "Vou pensar." | "O que falta para decidir?" Marque dia e hora para voltar. |

**Não prometa** o que ainda não existe: conferência automática do Pix do aluguel, cobrança de
mensalista, bloqueio de quem falta, controle de cantina e aplicativo na loja. Também não prometa que
vão aparecer clientes novos: o link facilita para quem já procura a quadra.

## Mensagens prontas

Para quem você já conhece:

> Fala, [nome]! Fiz um site para o pessoal reservar a quadra pelo celular, sem ficar trocando
> mensagem. Queria te mostrar em 10 minutos aí na quadra e ouvir o que você acha. Pode ser amanhã às
> 15h?

Para quem foi indicado:

> Oi, [nome]! O [quem indicou] me passou seu contato. Eu jogo racha aqui na região e fiz uma página
> em que o cliente vê os horários livres da quadra e pede pelo celular. Posso passar aí amanhã às 15h
> para te mostrar? São 10 minutos.

No dia seguinte à visita, para quem não decidiu:

> [nome], obrigado pelo tempo ontem! Você comentou que [a dor, com as palavras dele]. A demonstração
> está aqui: [endereço]/quadras?utm_source=whatsapp. Passo aí na quinta às 15h para a gente fechar ou
> eu entender o que faltou?

Três dias depois de vender:

> [nome], como foram os primeiros pedidos? Alguma coisa te atrapalhou?

Pare depois da segunda mensagem sem resposta.

## Acompanhamento

Guarde em uma planilha **sua**, com uma linha por quadra. **Não ponha contatos neste repositório: ele
é público.** Colunas: quadra, bairro, dono, contato, quem indicou, data da visita, a dor nas palavras
dele, resposta, objeção, próximo passo e data.

Toda noite, olhe duas coisas: quem tem próximo passo amanhã e o funil do dia
(`npm run funil -- --remote`). Quando três donos recusarem pelo mesmo motivo, mude a oferta ou o
produto antes da quarta visita.

## Se algo não estiver pronto

- **Login do Google fora:** mostre a demonstração de `/quadras` e marque o cadastro para outro dia.
- **Pix da mensalidade fora:** venda por link de pagamento da AbacatePay e libere a quadra com
  `npm run liberar` (README, "Mensalidade"). Confirme antes com a organização se conta no ranking.
- **Uma quadra desistiu em 7 dias:** devolva o valor inteiro no painel da AbacatePay e pergunte o
  motivo. O período sai sozinho.
