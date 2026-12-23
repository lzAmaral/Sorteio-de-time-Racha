# ⚽ VaiTerRacha — Sorteio do Racha

[![CI](https://github.com/lzAmaral/Sorteio-de-time-Racha/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/lzAmaral/Sorteio-de-time-Racha/actions/workflows/ci.yml)
[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue.svg)](LICENSE)

**Cola a lista do grupo, define quantos times e pronto:** sorteio equilibrado, cor de
colete pra cada time e o resultado pronto pra mandar no zap.

- 🆓 Grátis, sem cadastro, direto no navegador (mobile-first)
- 📋 Entende a lista colada do WhatsApp em qualquer formato (números, emojis, `(g)`, `⭐`)
- ⚖️ Sorteio equilibrado por notas privadas (1–5) com goleiro garantido em cada time
- ⏳ Reservas/suplentes: ficam fora do sorteio e saem numa lista de espera no resultado
- 🎽 Cores de colete reais de quadra (preto, branco, laranja, azul…)
- 💬 Resultado formatado para copiar ou mandar direto no WhatsApp
- 🔒 As notas ficam **só no navegador do organizador** — ninguém descobre a própria nota

## Rodando

```bash
npm install
npm run dev       # só o site, em http://localhost:3000
npm test          # testes do domínio, dos contratos, do banco e do Worker
npm run typecheck
npm run boundaries  # confere quem importa quem entre os módulos
npm run build     # gera o site estático em apps/web/out
```

Para rodar como em produção, com site e API no mesmo endereço:

```bash
npm run build     # o Worker serve o site já gerado
npm run dev:api   # http://localhost:8787, API em /api/health
```

O `dev:api` cria e atualiza sozinho um banco local em `apps/api/.wrangler`, sem conta na
Cloudflare. Para começar do zero, apague essa pasta.

Mudou algo em `apps/web`? Rode `npm run build` de novo. Mudança em `apps/api` recarrega
sozinha.

Requisitos: Node 22.19 ou mais novo (repo usa npm workspaces).

## Publicando

Um único Cloudflare Worker, `vaiterracha`, serve o site e a API
([ADR-0008](docs/decisoes/ADR-0008-monolito-modular.md)). Todo push na `master` atualiza o
banco e publica sozinho depois que o CI passa. Sem o segredo `CLOUDFLARE_API_TOKEN`, o job de deploy
termina com um aviso e não publica nada.

Configuração no GitHub, em **Settings → Secrets and variables → Actions**:

| Nome | Tipo | Para quê |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | segredo | Token criado do modelo **Edit Cloudflare Workers**, mais a permissão **Account → D1 → Edit** (o modelo não inclui), restrito a esta conta |
| `CLOUDFLARE_ACCOUNT_ID` | segredo | ID da conta. Opcional se o token só enxerga uma |
| `NEXT_PUBLIC_SITE_URL` | variável | Endereço público usado no link canônico e na prévia do WhatsApp. Sem ela, vale `https://vaiterracha.app` |
| `NEXT_PUBLIC_SALES_WHATSAPP` | variável | WhatsApp de ajuda para donos de quadra, só números com 55 e DDD. Aparece no site. Sem ela, a tela manda falar com quem apresentou o produto |

Para publicar da sua máquina:

```bash
npm exec --workspace=@racha/api -- wrangler login   # só na primeira vez
NEXT_PUBLIC_SITE_URL=https://endereco-publico npm run deploy
```

### Banco de dados

O banco é um Cloudflare D1 chamado `vaiterracha`. Ele precisa existir antes do primeiro
deploy; até lá, o deploy para na etapa do banco e a versão atual continua no ar. Crie uma
vez só:

```bash
npm exec --workspace=@racha/api -- wrangler d1 create vaiterracha --location enam --update-config=false
```

O banco `vaiterracha` já existe e o ID está em `apps/api/wrangler.jsonc`. Só repita o
comando para usar outra conta, trocando o ID nesse arquivo.

O deploy aplica as migrations **antes** de publicar o código. Por alguns instantes, e
depois de um rollback, o código antigo roda com o banco novo. Por isso, migration só
acrescenta: para remover ou renomear, primeiro publique o código que não usa mais a coluna,
e só depois a migration.

Para guardar uma cópia fora da Cloudflare e recuperar os dados, siga
[Operação → Cópia de segurança](docs/operacao.md#cópia-de-segurança).

### Funil do dia

```bash
npm run funil                          # hoje, no banco local do dev:api
npm run funil -- 2027-01-05            # outro dia, no horário de Brasília
npm run funil -- 2027-01-05 --remote   # banco de produção; exige `wrangler login`
```

Mostra quantas vezes cada evento aconteceu e de onde vieram as visitas. Só lê o banco. Para
a origem aparecer, link divulgado leva `?utm_source=whatsapp`, `instagram`, `google` ou
`indicacao`; sem isso, a visita do WhatsApp conta como "Direto".

### Login com Google

Só o dono da quadra entra em uma conta. Sem as quatro variáveis abaixo, o login responde
`501` e o resto do site funciona.

1. No [Google Cloud](https://console.cloud.google.com/auth/overview), crie um projeto e
   registre o app em **Google Auth Platform**, com público **External**. Não adicione escopo:
   o login usa só nome, e-mail e foto. Em **Audience**, clique em **Publish app**.
2. Em **Clients → Create client**, escolha **Web application** e cadastre os endereços de
   retorno (**Authorized redirect URIs**), exatamente assim:
   - `https://endereco-publico/api/auth/callback/google`
   - `http://localhost:8787/api/auth/callback/google`
3. Copie o ID e o segredo na hora: o Google não mostra o segredo de novo.
4. Grave as variáveis. Cada comando pede o valor e já publica:

```bash
npm exec --workspace=@racha/api -- wrangler secret put PUBLIC_URL            # https://endereco-publico
npm exec --workspace=@racha/api -- wrangler secret put GOOGLE_CLIENT_ID
npm exec --workspace=@racha/api -- wrangler secret put GOOGLE_CLIENT_SECRET
openssl rand -base64 32 | npm exec --workspace=@racha/api -- wrangler secret put BETTER_AUTH_SECRET
```

`PUBLIC_URL` é a única origem aceita. Ao trocar de domínio, troque também a variável e o
endereço de retorno no Google. Trocar o `BETTER_AUTH_SECRET` desconecta todo mundo.

Na sua máquina, copie `apps/api/.dev.vars.example` para `apps/api/.dev.vars` e preencha. Para
entrar sem o Google, deixe o `dev:api` rodando e use `node apps/api/test/support/session.ts`.

### Mensalidade (AbacatePay)

A quadra paga por Pix, pela API v2 da AbacatePay. Sem as variáveis abaixo, só a compra fica
fora do ar. No painel dela, com o **Modo Teste** ligado para testar ou desligado para valer:

1. **Integração → API → Nova chave**: versão v2, permissões `TRANSPARENT:CREATE` e
   `TRANSPARENT:READ`.
2. **Integração → Webhooks → Criar webhook**: versão v2, URL
   `https://endereco-publico/api/billing/webhook`, secret gerado com `openssl rand -hex 32` e os
   eventos `transparent.completed`, `transparent.refunded`, `transparent.disputed` e
   `transparent.lost`.
3. Grave cada valor. A chave de assinatura é a que aparece na
   [documentação](https://docs.abacatepay.com/pages/notificacoes/seguranca), igual para todos.

```bash
npm exec --workspace=@racha/api -- wrangler secret put ABACATEPAY_API_KEY
npm exec --workspace=@racha/api -- wrangler secret put ABACATEPAY_WEBHOOK_SECRET
npm exec --workspace=@racha/api -- wrangler secret put ABACATEPAY_WEBHOOK_HMAC_KEY
```

Chave e webhook precisam ser do mesmo ambiente: ao ir para produção, crie os dois de novo e
troque as variáveis. Na sua máquina, elas ficam em `apps/api/.dev.vars` (modelo em
`.dev.vars.example`).

Se o webhook falhar, um cron confere as compras em aberto a cada 5 minutos. Para liberar uma
quadra que pagou por fora, como em um link de pagamento:

```bash
npm run liberar -- arena-do-ze 3            # 3 meses, no banco local
npm run liberar -- arena-do-ze 3 --remote   # produção; exige `wrangler login`
```

## Voltando uma versão

```bash
npm exec --workspace=@racha/api -- wrangler deployments list
npm exec --workspace=@racha/api -- wrangler rollback <VERSION_ID> --message "motivo"
curl https://endereco-publico/api/health   # "version" precisa ser o VERSION_ID escolhido
```

Pelo painel da Cloudflare: **Workers & Pages → vaiterracha → Deployments → ⋯ → Rollback**.

- O próximo push na `master` publica o código atual de novo. Reverta também o commit com
  problema (`git revert`).
- O rollback troca código e site juntos, mas **não desfaz mudança no banco**.

## Estrutura

```
packages/core       # domínio puro: sorteio, regras de horário e preço, Pix copia e cola
packages/contracts  # schemas Zod e rotas: a única ponte entre a web e a API
packages/db         # schema Drizzle e migrations do D1
apps/web            # Next.js 15 + Tailwind 4 — fluxo de 3 passos
apps/api            # Cloudflare Worker (Hono): serve o site estático e a API
docs/               # visão de produto, negócio, arquitetura, algoritmo, roadmap, ADRs e pesquisa
```

O `npm run boundaries`, que também roda no CI, falha se um módulo da API importar arquivo
interno ou tabela de outro, se a web importar o banco ou a API, ou se um pacote importar um
app.

### Implementar uma rota da API

Toda rota da [arquitetura](docs/03-arquitetura.md#contratos-da-api) já existe. As que ainda não
têm código respondem `501`. Para dar código a uma, troque `notImplemented` no módulo dono:

```ts
// apps/api/src/modules/arenas/index.ts
route(getPublicArena, async ({ params, db, now }) => {
  const arena = await findPublished(db, params.slug, now);
  if (!arena) throw new ApiError("not_found");
  return arena;
}),
```

O código recebe a entrada já validada, a conta e o dono já conferidos. A resposta passa pelo
schema do contrato: campo a mais vira erro 500, em vez de vazar. O contrato de cada rota
fica em `packages/contracts/src/<módulo>.ts`; rota nova começa ali, com `endpoint({ … })`, e
depois entra na lista de rotas do módulo com `route(…)`.

### Mudar o banco

1. Altere `packages/db/src/schema/<módulo>.ts`.
2. Rode `npm run db:generate -- --name o_que_mudou` e revise o SQL em `packages/db/migrations`.
3. Envie o schema e os arquivos gerados juntos. Um teste falha se faltar a migration. Nunca
   edite uma migration que já foi para a `master`.

Para gravar uma lista, use `selectRows` do `@racha/db`: o D1 aceita só 100 parâmetros por
consulta, e `values([...])` passa disso com cerca de 20 linhas.

## Documentação

| Doc | Conteúdo |
|---|---|
| [Visão de produto](docs/01-visao-produto.md) | Estratégia em 3 camadas (grátis → organizador → arena) |
| [Negócio](docs/02-negocio.md) | Monetização B2B para donos de quadra, pricing, go-to-market |
| [Arquitetura](docs/03-arquitetura.md) | Monorepo, invariantes do core, evolução por fases |
| [Algoritmo](docs/04-algoritmo.md) | Parser do WhatsApp + sorteio (greedy + hill-climbing) |
| [Roadmap](docs/05-roadmap.md) | Fases 0–4 com status |
| [Pesquisa](docs/pesquisa/) | Mercado (Elenko, concorrentes, preços B2B) e projetos open-source |
| [Decisões](docs/decisoes/) | ADRs |
| [Venda](docs/07-venda.md) | Roteiro da visita, respostas e mensagens para donos de quadra |

## Por que existe

O mercado B2C de apps de pelada é saturado e grátis; donos de quadra pagam R$ 97–250/mês
por sistemas que só fazem agenda. Este projeto usa o sorteio grátis como aquisição e mira
o B2B: um painel para arenas que **gerencia o racha e garante o pagamento por jogador** —
ciclo que ninguém fecha no Brasil hoje. Detalhes na [pesquisa](docs/pesquisa/01-mercado.md).

## Licença

[MIT](LICENSE) © 2026 Luiz Amaral
