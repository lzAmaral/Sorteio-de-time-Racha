# DESIGN.md · VaiTerRacha

> Se este arquivo e o código discordarem, vale o código até o dono do projeto decidir.
> Anote o conflito em Perguntas abertas.

## Produto
Aluguel de quadra esportiva pelo celular. Três usos, todos com o celular na mão:
- **Cliente:** abre o link da quadra, escolhe um horário livre e reserva em menos de 1 minuto,
  sem criar conta.
- **Dono da quadra:** vê o dia, quem pagou e o que está livre, e lança a reserva de telefone.
  É quem paga.
- **Organizador:** cola a lista do grupo e sorteia os times. Grátis e funciona sem internet.

**Tarefa principal:** achar um horário livre e reservar.

## Público e voz
Gente de todas as idades, na beira da quadra, com pressa e sol na tela. Português do Brasil,
informal e direto: "Toque num horário livre", "Pague até 16h32". Sem gíria forçada nas telas de
dinheiro. Datas "qua., 23/12", horas "19h30", valores "R$ 120,00".

## Sensação
**Palavras:** direto, confiável, rápido.
**Nunca parecer:** casa de apostas. Nada de neon, número piscando ou urgência falsa do tipo
"última vaga".

## Marca: piso azul, linha branca, número de camisa
A identidade sai da própria quadra. O topo azul é o piso, as bordas são as linhas, e a letra
condensada é o número nas costas. As cores vivas ficam para os coletes do sorteio.

| Papel | Cor | Onde |
|---|---|---|
| Azul quadra `primary` | `#1846D6`, letra branca (7,3) | A ação principal, uma por tela; os links; o topo com o nome da quadra |
| Tinta `foreground`, `selected` | `#14171F` | Texto, bordas e **o que está escolhido** |
| Cal `muted` | `#F4F2EC` | Barra de baixo e grupos de informação. Texto de apoio `#565C69` (6,0) |
| Branco `background` | `#FFFFFF` | A tela |
| Livre, confirmado, pago `success` | `#0B5D33` sobre `#DDF3E4` (6,9) | Com certo |
| Pendente, com prazo `pending` | `#6B4300` sobre `#FFE7A3` (7,1) | Com relógio e borda tracejada |
| Problema `destructive` | `#9B1C1C` sobre `#FDE3E0` (6,7) | Com triângulo |
| Ocupado `bg-busy` | Riscado, tinta de apoio sobre cal | O que não dá para tocar |

- **Situação nunca depende só da cor.** Livre é cheio, ocupado é riscado, pendente é tracejado e
  escolhido é tinta. Em preto e branco continua dando para ler.
- **Azul é ação, tinta é escolha.** Item escolhido nunca fica azul.
- **Símbolo:** a camisa que já existe (`apps/web/app/icon.svg`), branca no azul.

## Letra
Archivo, uma só, com o eixo de largura. **Três tamanhos na tela:**

| Classe | Medida | Para |
|---|---|---|
| `type-display` | 34/36, condensada, 700 | Título da tela, horário escolhido, valor total |
| `type-title` | 20/26, 600 | Título de seção, hora na lista |
| (padrão) | 16/24, 400 ou 600 | Todo o resto, inclusive botão, campo e apoio |

`type-hero` (52/50) só abre o sorteio, a oferta e o login. Os tamanhos do Tailwind (`text-sm`,
`text-xl`…) não existem no projeto. Para diminuir a importância, use a cor de apoio, não letra
menor.

## Espaço e forma
- Escala 4, 8, 12, 16, 24, 32, 48. Margem da tela 16. Dentro do grupo, 8 a 12; entre grupos, 24 a 32.
- Borda de 1,5 px de tinta (`border`). Entre itens da mesma lista, `border-divider`.
- Cantos: 12 px (`rounded-lg`) em botão, campo e grupo; 8 (`rounded-sm`) no selo; 20
  (`rounded-xl`) na folha que sobe.
- **Sem** sombra, degradê, cartão dentro de cartão ou ícone de enfeite.

## Peças
Veja todas com seus estados em `http://localhost:3000/guia` (`npm run dev`). O guia não vai para o
site publicado. Cor sempre por papel (`bg-primary`, `text-link`), nunca `#hex` na tela. Os papéis
estão em `apps/web/app/globals.css`; as peças, em `apps/web/components/ui/`.

| Peça | Quando usar |
|---|---|
| `court-header` | O topo azul, de borda a borda, com o nome da tela |
| `segmented` | Trocar de quadra, dentro do topo azul |
| `tab-strip` | Os dias, em fileira que desliza |
| `slot-row` | Uma linha do dia: `free`, `busy`, `pending`, `booked`. A mesma para cliente e dono |
| `stepper` | Quanto tempo, quantos times: menos e mais |
| `button` | `default` (azul) uma vez por tela, com `size="lg"` (56 px). `outline` para o resto, `link` para ação de texto, `destructive` para tirar e cancelar, `court` em cima do azul. `loading` ao enviar |
| `back-link` | "Voltar aos horários", no alto. Diz para onde volta |
| `option` | Escolher entre poucos: duração, dias em que abre, plano. `multiple` quando vale mais de um |
| `action-bar` | Resumo e ação principal presos embaixo, sobre cal |
| `field`, `input`, `textarea`, `native-select` | Todo campo, com rótulo visível e erro que diz como corrigir |
| `badge` | Situação: `success`, `pending`, `destructive`. O ícone já vem junto. `size="sm"` dentro de linha |
| `alert` | Aviso que fica na tela, com `title` curto. `destructive` diz o que falhou e como resolver |
| `copy-button` | Copiar link ou código, com a confirmação no próprio botão |
| `drawer` | Decisão rápida sem sair da tela. Carregar sob demanda na página pública e na agenda. Com campo de texto, `DrawerKeyboardProvider` em volta do conteúdo, e título e botão fora da parte que rola |
| `toast` | Só no painel, para o que dá para desfazer |

**Como as peças reagem**
- **Passar o mouse** escurece um tom, menos que o escolhido.
- **Foco** aparece só pelo teclado: anel de tinta; branco em cima do azul e da tinta.
- **Desativado** fica com borda e letra de apoio, legível, nunca transparente.
- **Enviando** trava o botão, mantém o tamanho e mostra o giro. Troque o texto ("Enviando…").
- **Carregando** mostra os lugares em cal. Com texto, diz o que está buscando.
- **Alvo de toque** de 44 px ou mais; a ação da tela tem 56, e opção, 48.

## Uma marca por tela
Cada tela tem um elemento forte e o resto fica quieto: o dia em blocos na página da quadra e na
agenda, o prazo do Pix na reserva, a contagem de vagas na presença, os times na cor do colete no
sorteio.

## Referências
- **Nubank** — pegar: valor grande, uma decisão por tela, confirmação sem dúvida. Evitar:
  esconder ação importante em menu (assumido).
- **iFood** — pegar: opções em fileira que desliza e resumo fixo embaixo. Evitar: excesso de
  banner, selo e promoção (assumido).
- **Google Agenda** — pegar: dia em blocos, buraco visível de relance. Evitar: texto minúsculo
  e muitas cores na visão de semana (assumido).

## Limites
- **Tela:** 360 px primeiro. O painel também funciona no computador.
- **Leitura:** contraste AA, corpo com 16 px. Só tema claro.
- **Peso:** perto de 145 KB de JavaScript inicial na página de reserva.
- **Ícones:** lucide, 20 px. **Componentes:** shadcn sobre Base UI. Escolhas em
  [docs/pesquisa/04-bibliotecas-ui.md](docs/pesquisa/04-bibliotecas-ui.md).
- **Movimento:** curto, só para mostrar que algo mudou. Respeita quem pede menos animação.

## Desenhos
As telas foram desenhadas no Paper antes do código: arquivo
[Scratchpad](https://app.paper.design/file/01MAJ9VMSEKVBXED2R4B1V3CP3/Pa1). As pranchetas "Não usar"
são caminhos descartados.

## Decisões
- 2026-12-25 — Identidade nova: azul de piso, linha e letra condensada, no lugar do laranja com
  Geist — o dono do projeto achou a anterior pobre e sem cara de produto. Direção B do Paper.
- 2026-12-25 — O dia é uma lista de blocos, igual para o cliente e para o dono — quem conhece uma
  tela lê a outra.
- 2026-12-25 — O horário escolhido cresce de meia em meia hora ali mesmo, e "Passar para 14h30"
  move o início — a pessoa pensa primeiro na hora, depois em quanto tempo.
- 2026-12-25 — Ocupado em sequência vira um bloco só — a página não conta quantas reservas são.
- 2026-12-25 — O botão do WhatsApp é azul como qualquer ação principal — verde aqui quer dizer
  livre ou pago.
- 2026-12-25 — Agenda: uma quadra por vez, trocada no topo — com a letra em 16 px, colunas lado a
  lado cortavam os nomes.
- 2026-12-25 — Agenda: "Nas outras quadras" resume as que não estão na tela, e os pedidos aparecem
  todos juntos — trocar de quadra não pode esconder um pedido com prazo.
- 2026-12-25 — Sorteio: tocar na linha do jogador abre nota, goleiro, reserva e remover — em 360 px
  não cabem oito alvos de 44 px na mesma linha.
- 2026-12-25 — Presença: um bloco por vaga, até 15 por fileira — de longe, já se vê quanto falta.
- 2026-12-25 — Times e nomes saem embaralhados do sorteio — a ordem do algoritmo ia da maior nota
  para a menor e entregava as notas, que são privadas.
- 2026-12-22 — Só tema claro no desafio — uso de dia e metade dos estados para desenhar.
- 2026-12-22 — Agenda: o que pede resposta vem primeiro, o dia embaixo — a tela responde "o que
  falta?" e "tem horário à noite?" sem nenhum toque.
- 2026-12-22 — Agenda: a semana é um resumo por dia, com os livres por período — sete colunas não
  dão para ler no celular.
- 2026-12-22 — Agenda: o que já passou hoje fica recolhido — a tela começa em agora.
- 2026-12-22 — Recusar e cancelar esperam 6 segundos com "Desfazer"; sair da tela envia na hora —
  não há volta no servidor, e quem recusou e foi embora espera que esteja recusado.
- 2026-12-22 — Confirmar pede um toque para abrir e outro para confirmar — é onde cabe o lembrete de
  olhar o extrato.

## Perguntas abertas
- O que evitar de cada referência (assumido acima).
- Foto da quadra na página pública? Os contratos ainda não preveem imagem.
- As telas de pagamento pelo Mercado Pago (ADR-0009) estão desenhadas, mas ainda não no código: até
  lá, o pedido continua sendo confirmado pelo dono.
