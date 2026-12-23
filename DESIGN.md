# DESIGN.md · VaiTerRacha

> Se este arquivo e o código discordarem, vale o código até o dono do projeto decidir.
> Anote o conflito em Perguntas abertas.

## Produto
Aluguel de quadra esportiva pelo celular. Três usos, todos com o celular na mão:
- **Cliente:** abre o link da quadra, escolhe um horário livre e reserva em menos de 1 minuto,
  sem criar conta.
- **Dono da quadra:** vê o dia, confirma pedidos com um toque e bloqueia horário de telefone.
  É quem paga.
- **Organizador:** cola a lista do grupo e sorteia os times. Grátis e funciona sem internet.

**Tarefa principal:** achar um horário livre e reservar.

## Público e voz
Gente de todas as idades, na beira da quadra, com pressa e sol na tela. Português do Brasil,
informal e direto: "Escolha um horário", "Pedido enviado". Sem gíria forçada nas telas de
dinheiro. Datas "qua., 23/12", horas "19h30", valores "R$ 120,00".

## Sensação
**Palavras:** direto, confiável, rápido.
**Nunca parecer:** casa de apostas. Nada de neon, número piscando ou urgência falsa do tipo
"última vaga".

## Marca
- **Símbolo:** a camisa que já existe (`apps/web/app/icon.svg`).
- **Destaque:** laranja colete `#f97316`, **sempre com texto preto** (contraste 6,3). Branco no
  laranja não passa (2,8). Texto e link laranja no fundo branco usam `#c2410c` (5,2).
- **Base:** branco, preto `#18181b` e cinza `#52525b` para apoio.
- **Situação** nunca depende só da cor: tem sempre texto ou ícone.
  - Livre e confirmado: verde `#166534` sobre `#dcfce7`.
  - Pendente: `#713f12` sobre amarelo `#fef08a`, com relógio.
  - Problema: vermelho `#991b1b` sobre `#fee2e2`.
- **Onde vai o laranja:** a ação principal da tela e a marca. Uma vez por tela.
- **Letra:** Geist, já em uso, com números alinhados em horários e preços.

## Peças
Veja todas com seus estados em `http://localhost:3000/guia` (`npm run dev`). O guia não vai para o
site publicado. Cor sempre por papel (`bg-primary`, `text-link`), nunca `zinc-400` ou `#hex` na tela.
Os papéis estão em `apps/web/app/globals.css`; as peças, em `apps/web/components/ui/`.

| Peça | Quando usar |
|---|---|
| `button` | Laranja (`default`) uma vez por tela. `whatsapp` no lugar dele quando a ação abre o WhatsApp. `selected` para ligado. `loading` ao enviar |
| `option` | Escolher entre poucos: dia, quadra, horário, duração, plano. `multiple` quando vale mais de um, como os dias da semana |
| `action-bar` | Resumo e ação principal presos embaixo |
| `field`, `input`, `textarea` | Todo campo, com rótulo visível e erro que diz como corrigir |
| `badge` | Situação: `success`, `pending`, `destructive`, sempre com palavra |
| `native-select` | Lista longa, como a hora de abrir: usa a roda do próprio celular |
| `alert` | Aviso que fica na tela. `destructive` diz o que falhou e como resolver, perto do botão |
| `copy-button` | Copiar link ou código, com a confirmação no próprio botão |
| `drawer` | Decisão rápida sem sair da tela. Carregar sob demanda na página pública e na agenda. Com campo de texto, `DrawerKeyboardProvider` em volta do conteúdo, e título e botão fora da parte que rola |
| `toast` | Só no painel, para o que dá para desfazer |
| `card` | Agrupar no painel e no sorteio. Não pôr um dentro do outro |

**Como as peças reagem**
- **Escolhido** é preto. Laranja é ação, nunca seleção.
- **Passar o mouse** escurece só a borda ou um tom do fundo, menos que o escolhido.
- **Foco** aparece só pelo teclado: anel preto.
- **Desativado** fica cinza e legível, não transparente.
- **Enviando** trava o botão, mantém tamanho e mostra o giro. Troque o texto ("Enviando pedido…").
- Botão pequeno (`sm`, `icon-sm`) tem área de toque de 44 px: deixe 8 px livres em volta.

## Referências
- **Nubank** — pegar: valor grande, uma decisão por tela, confirmação sem dúvida. Evitar:
  esconder ação importante em menu (assumido).
- **iFood** — pegar: opções em fileira que desliza e resumo fixo embaixo. Evitar: excesso de
  banner, selo e promoção (assumido).
- **Google Agenda** — pegar: dia em blocos, buraco visível de relance. Evitar: texto minúsculo
  e muitas cores na visão de semana (assumido).

## Limites
- **Tela:** 360 px primeiro. O painel também funciona no computador.
- **Toque:** alvo de 44 px ou mais, ação principal ao alcance do polegar, campo com letra de 16 px.
- **Leitura:** contraste AA, corpo com 16 px. Só tema claro.
- **Peso:** até 145 KB de JavaScript inicial na página de reserva.
- **Ícones:** lucide. **Componentes:** shadcn sobre Base UI. Escolhas em
  [docs/pesquisa/04-bibliotecas-ui.md](docs/pesquisa/04-bibliotecas-ui.md).
- **Movimento:** curto, só para mostrar que algo mudou. Respeita quem pede menos animação.

## Decisões
- 2026-12-22 — Direto e confiável — o dono confia dinheiro e agenda ao sistema.
- 2026-12-22 — Laranja, e não verde — lembra o colete, foge do padrão do futebol e deixa o verde
  livre para "horário livre".
- 2026-12-22 — Texto preto no laranja — branco não se lê no sol.
- 2026-12-22 — O sorteio também ganha o laranja, sem mudar o funcionamento — um produto só.
- 2026-12-22 — Só tema claro no desafio — uso de dia e metade dos estados para desenhar.
- 2026-12-22 — Agenda: pedidos primeiro, dia em blocos embaixo — a tela responde "o que falta?" e
  "tem horário à noite?" sem nenhum toque.
- 2026-12-22 — Agenda: até 5 quadras lado a lado em 360 px, com a hora só no eixo e o primeiro nome
  em 13 px — comparar as quadras vale mais que ler tudo; tocar no nome da quadra abre ela sozinha.
- 2026-12-22 — Agenda: a semana é um resumo por dia, com os livres por período — sete colunas não
  dão para ler no celular.
- 2026-12-22 — Agenda: o que já passou hoje fica recolhido — a tela começa em agora.
- 2026-12-22 — Recusar e cancelar esperam 6 segundos com "Desfazer"; sair da tela envia na hora —
  não há volta no servidor, e quem recusou e foi embora espera que esteja recusado.
- 2026-12-22 — Confirmar pede um toque para abrir e outro para confirmar — é onde cabe o lembrete de
  olhar o extrato.

## Perguntas abertas
- O que evitar de cada referência (assumido acima).
- Na lista de jogadores do sorteio, os botões e as estrelas têm menos de 44 px. Rever quando a
  T12 mexer nessa tela.
- Foto da quadra na página pública? Os contratos ainda não preveem imagem.
