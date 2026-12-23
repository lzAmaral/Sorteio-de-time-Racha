# Plano do desafio — 23/12/2026 a 21/01/2027

Meta: **R$ 1.000 em mensalidades de quadras até 21/01, 23h59**. Decisões de base:
[ADR-0007](decisoes/ADR-0007-monetizar-no-desafio.md) (o que vender) e
[ADR-0008](decisoes/ADR-0008-monolito-modular.md) (como modular). Pesquisas:
[maior dor do mercado](pesquisa/03-dor-do-mercado.md) e
[bibliotecas de UI](pesquisa/04-bibliotecas-ui.md).

## O fluxo que precisa funcionar

1. O dono cadastra quadras, horários e preços pelo celular.
2. Paga a mensalidade e publica a página.
3. Põe o link no WhatsApp e no Instagram da quadra.
4. O cliente vê os horários livres, reserva e paga o Pix da quadra, sem criar conta.
5. O dono confirma com um toque, e o horário some da página.
6. O cliente manda a lista de presença ao grupo e sorteia os times.

## Marcos

| Até | Precisa ser verdade | Se não for |
|---|---|---|
| 23/12 | Produto certo inscrito e app no ar em endereço provisório | Parar o resto e resolver |
| 28/12 | Uma quadra real cadastrada recebe uma reserva de teste | Cortar a T12 e a visão de semana; horário fixo fica |
| 31/12 | Um Pix real pagou uma mensalidade | Vender por link de pagamento e liberar o acesso à mão |
| 08/01 | 3 quadras pagantes | Rever preço e oferta com quem recusou |
| 21/01 | R$ 1.000: 5 quadras no trimestral ou 11 no mensal | — |

## Tasks do dono (nenhum agente resolve)

- [ ] **D1 — até 23/12, 23h59:** cadastrar o VaiTerRacha como produto do desafio.
- [ ] **D2 — confirmar com a organização:** Pix avulso conta no ranking? Como a ListaMRR
      separa dois produtos na mesma conta da AbacatePay?
- [ ] **D3:** chaves de teste e produção da AbacatePay; pedir a liberação de assinaturas.
- [ ] **D4:** registrar vaiterracha.app e vaiterracha.com.br.
- [ ] **D5:** credencial OAuth do Google para o login do dono (T05).
- [ ] **D6:** token da Cloudflare nos segredos do GitHub para o deploy automático (T01).
- [ ] **D7:** conversar com 3 donos de quadra antes da T06. Perguntar como reservam hoje,
      quanto perdem com furo, o que cobram por horário e se pagariam R$ 97.

## Tasks de desenvolvimento

Cada task é uma branch e um PR. **Pastas** é tudo o que ela pode alterar; precisou de
outra, pare e registre no PR. Aceite comum: `npm run typecheck`, `npm test` e
`npm run build` passam, e telas novas funcionam em 360px.

| Onda | Em paralelo | Depende de |
|---|---|---|
| 1 | T01 deploy, T02 base, T03 regras de horário, T04 Pix | T02 entra depois da T01 |
| 2 | T14 base de UI, depois T05 conta e quadra; T10 métricas | T01, T02, T03 |
| 3 | T06 reserva pública, T07 agenda do dono, T08 mensalidade | T04, T05 |
| 4 | T09 oferta, T11 pronto para vender | T06, T07, T08 |
| 5 | T12 presença e sorteio | T06 |

### T01 — Publicar em um Worker (atualiza #1)
**Pastas:** `apps/api/wrangler.jsonc`, `apps/api/src/index.ts`, `.github/workflows/`, `apps/web/public/sw.js`
- [x] Um Worker serve o `out/` do Next e responde `GET /api/health`
- [ ] App abre em endereço provisório; deploy automático no push da `master`
- [x] `/q/qualquer-coisa` e `/r/qualquer-coisa` entregam suas páginas sem 404
- [x] Service worker nunca guarda `/api/*`, `/q/*` nem `/r/*`; `CACHE_VERSION` incrementada
- [x] Rollback testado e descrito no README

### T02 — Base: contratos, banco e esqueleto da API (parte da #9)
**Pastas:** `packages/contracts/`, `packages/db/`, `apps/api/src/`, `package.json`, `.github/workflows/`
- [x] Schemas Zod de todas as rotas da [arquitetura](03-arquitetura.md#contratos-da-api)
- [x] Schema Drizzle completo e migration inicial aplicada em D1 local
- [x] Pasta e `index.ts` de cada módulo; rotas ainda não feitas respondem `501`
- [x] Ocupar e liberar `booking_slots` em transação, com teste de disputa pelo mesmo horário
- [x] Erro em formato único: `{ error: { code, message } }`
- [x] CI falha se um módulo importar arquivo interno de outro
- [x] `npm test` na raiz passa a rodar todos os workspaces

### T03 — Regras de horário e preço no core (parte da #15)
**Pastas:** `packages/core/src/schedule/`, `packages/core/test/schedule/`
- [x] Funcionamento + reservas → horários livres, em blocos de 30 minutos
- [x] Preço por dia e faixa; reserva que cruza duas faixas soma cada parte
- [x] Funcionamento que passa da meia-noite
- [x] Horário fixo semanal gera as próximas datas e aponta conflitos
- [x] Transições de estado inválidas são recusadas

### T04 — Pix copia e cola no core (nova)
**Pastas:** `packages/core/src/pix.ts`, `packages/core/test/pix.test.ts`
- [x] `buildPixCode({ key, name, city, amountCents })` gera BR Code com CRC16 correto
- [x] Testes com exemplo oficial do Banco Central, acentos, limites e chave inválida
- [ ] Código lido por pelo menos dois bancos reais antes de ir para venda

### T05 — Conta do dono e cadastro da quadra (parte das #9 e #15)
**Pastas:** `apps/api/src/modules/{identity,arenas}/`, `apps/web/features/{conta,quadra}/`, `apps/web/app/painel/`
- [ ] Login com Google via better-auth; link por e-mail só depois do domínio próprio
- [x] Dono cadastra de 1 a 5 quadras, funcionamento, preços e chave Pix em até 5 minutos
- [x] Prévia da página antes de pagar
- [x] Mensalistas que já existem entram no cadastro, para a página não mostrar horário ocupado como livre
- [x] Teste: dono A recebe 404 ao ler ou alterar dados do dono B

### T06 — Reserva pelo celular, sem conta (versão mínima da #21)
**Pastas:** `apps/api/src/modules/bookings/public/`, `apps/web/features/reserva/`, `apps/web/app/{q,reserva}/`
- [x] Do link ao pedido de reserva em menos de 1 minuto
- [x] Mostra preço, regras de cancelamento e valor total antes de confirmar
- [x] Dois pedidos simultâneos para o mesmo horário: um entra, o outro recebe `409` (teste)
- [x] Pedido segura o horário, mostra o prazo ao cliente e, se não confirmado, expira e libera
- [x] Até 145 KB de JavaScript inicial; folha inferior e QR sob demanda
- [x] Cliente vê o Pix da quadra, avisa pelo WhatsApp e acompanha a reserva por link próprio
- [x] Tela diz que a reserva só vale após a confirmação da quadra
- [x] Página pública não revela quem reservou (teste sobre o JSON)

### T07 — Agenda do dono (versão mínima da #15)
**Pastas:** `apps/api/src/modules/bookings/owner/`, `apps/web/features/agenda/`
- [x] Dia e semana legíveis no celular; pedidos pendentes em destaque
- [x] Confirmar, recusar, cancelar e marcar como pago com um toque; recusar e cancelar têm desfazer
- [x] Pedido chega ao dono pelo WhatsApp, com mensagem pronta enviada pelo cliente; notificação do navegador é extra
- [x] Aviso para conferir o Pix no extrato, não no comprovante
- [x] Botão "copiar horários livres de hoje" para mandar no WhatsApp
- [x] Reserva feita por telefone entra à mão e bloqueia o horário
- [x] Horário fixo ("toda quarta, 19h") criado uma vez, com aviso de conflito
- [x] Sem estoque, cantina ou relatório
- **Coordenação:** T06 e T07 usam as funções de `booking_slots` entregues pela T02.

### T08 — Mensalidade da quadra via AbacatePay (nova)
**Pastas:** `apps/api/src/modules/billing/`, `apps/web/features/assinatura/`
- [x] Pix avulso de 1 ou 3 meses pela API v2; preço definido no servidor
- [x] Webhook valida `X-Webhook-Secret` em tempo constante e o HMAC sobre o corpo bruto
- [x] Evento repetido ou fora de ordem libera **um** período por compra
- [x] Pagamento sem webhook é recuperado por consulta à AbacatePay
- [x] Renovar antes do fim soma ao prazo; aviso no painel antes de vencer
- [x] Vencida, a página para de aceitar pedidos, mas agenda e reservas continuam acessíveis
- [x] Segredos e query string do webhook não aparecem em log
- [ ] Compra completa no modo teste, depois um Pix real pelo celular

### T09 — Oferta para quadras e páginas legais (nova)
**Pastas:** `apps/web/app/{quadras,termos,privacidade}/`, `apps/web/components/landing-sections.tsx`, `apps/web/lib/site.ts`
- [x] Página para donos com demonstração navegável, preço e botão para começar
- [x] Página inicial mantém o sorteio e aponta donos de quadra para a oferta
- [x] Termos com cancelamento e reembolso; privacidade cobre nome e telefone de quem reserva
- [ ] Contato de suporte visível (as telas estão prontas; falta preencher `NEXT_PUBLIC_SALES_WHATSAPP` e `SELLER` em `apps/web/lib/site.ts`)

### T10 — Métricas do funil (atualiza #6)
**Pastas:** `apps/api/src/modules/events/`, `apps/web/lib/track.ts`
- [x] Eventos: oferta vista, quadra criada, Pix gerado, mensalidade paga, página publicada, reserva pedida e confirmada
- [x] Origem da visita registrada
- [x] Nome, telefone e chave Pix nunca são enviados
- [x] Um comando mostra o funil do dia

### T11 — Pronto para vender (nova)
**Pastas:** `docs/operacao.md`, `apps/api/src/middleware/`, `apps/web/e2e/`
- [x] Limite de pedidos por aparelho e telefone, para ninguém travar a agenda (antes da primeira quadra real)
- [ ] Backup do D1 fora da Cloudflare, com restauração ensaiada (comando e ensaio prontos em `docs/operacao.md`; falta a primeira cópia de produção)
- [ ] Alerta no celular quando `/api/health` cair ou webhook falhar
- [x] Revisão de segurança com foco em acesso entre quadras e webhook
- [ ] Fluxo completo testado em Android e iPhone, vindo do WhatsApp e do Instagram

### T12 — Presença e sorteio a partir da reserva (atualiza #10 e #16)
**Pastas:** `apps/api/src/modules/rachas/`, `apps/web/features/presenca/`, `apps/web/app/r/`, `apps/web/components/sorteio-flow.tsx`
- [x] Quem reservou cria a lista com um toque e manda o link no grupo
- [x] Jogador confirma sem conta; acima do limite vira reserva, na ordem de confirmação
- [x] Quem reservou tira nomes e muda o número de vagas, sem o grupo receber o link da reserva
- [x] Confirmados entram direto no sorteio, que segue funcionando sozinho e offline
- [x] Link leva à página da quadra para a próxima reserva

### T13 — Venda (atualiza #20; dono, com apoio de IA)
Roteiro da visita, respostas e mensagens prontas: [07-venda.md](07-venda.md).
- [ ] Demonstração de 10 minutos: reservar um horário da quadra **do próprio dono** na frente dele
- [ ] Cadastro feito junto com o cliente, na visita
- [ ] Lista de quadras da região com contato, resposta, objeção e próximo passo
- [ ] Vídeos curtos mostrando a reserva de verdade, sem parecer anúncio

### T14 — Base de UI (nova; antes da T05)
**Pastas:** `apps/web/package.json`, `package-lock.json`, `apps/web/components/ui/`, `apps/web/app/globals.css`, `DESIGN.md`
- [x] `DESIGN.md` aprovado pelo dono, com referências e o que evitar
- [x] Componentes e pacotes da [pesquisa de UI](pesquisa/04-bibliotecas-ui.md) instalados, com textos em português
- [x] Next atualizado para a última 15.5; `shadcn` em `devDependencies`
- [x] Sorteio sem mudança de comportamento; JavaScript da home não cresce

## Fora do desafio

Cobrança do racha entre jogadores, comissão, grupo salvo, busca de quadras por cidade,
Pix do aluguel com baixa automática e as issues #11 a #14, #17 a #19 e #22 a #24.
