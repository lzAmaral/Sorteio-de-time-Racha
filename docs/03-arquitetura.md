# Arquitetura

## Visão geral

Monorepo npm workspaces com o domínio isolado em um pacote puro (sem dependências de
framework), consumido pelo app web. Essa separação é deliberada para desenvolvimento
agêntico: o núcleo tem contrato estável e testes rápidos; a UI evolui sem tocar no domínio.

```
Sorteio-de-time-Racha/
├── packages/
│   └── core/                  # @racha/core — domínio puro em TypeScript
│       ├── src/
│       │   ├── types.ts       # Player, Vest, opções e resultados
│       │   ├── parser.ts      # lista colada do WhatsApp → Player[]
│       │   ├── balancer.ts    # Player[] → times equilibrados
│       │   ├── vests.ts       # paleta de coletes (cor, emoji, hex)
│       │   ├── formatter.ts   # times → texto pronto para o WhatsApp
│       │   └── index.ts       # API pública do pacote
│       └── test/              # Vitest — regras de negócio testadas aqui
├── apps/
│   └── web/                   # @racha/web — Next.js 15 (App Router) + Tailwind 4
│       ├── app/               # layout, página única do fluxo de sorteio
│       └── components/        # componentes do fluxo (3 passos)
└── docs/                      # produto, negócio, pesquisa, ADRs
```

## Decisões estruturais (resumo — detalhes nos ADRs)

| Decisão | Resumo | ADR |
|---|---|---|
| Stack TS + Next.js + Tailwind | Padrão dos projetos polidos do nicho; um só idioma no monorepo | [ADR-0001](decisoes/ADR-0001-stack.md) |
| Local-first, sem backend no MVP | Zero fricção e funciona na beira do campo; backend só na Fase 2 | [ADR-0002](decisoes/ADR-0002-local-first.md) |
| Marca: VaiTerRacha | vaiterracha.app — decisão e alternativas | [ADR-0005](decisoes/ADR-0005-marca-vaiterracha.md) |
| Infra: tudo Cloudflare | Workers + D1 + better-auth (Pages e Durable Objects revistos no ADR-0008) | [ADR-0006](decisoes/ADR-0006-cloudflare.md) |
| Aluguel pelo celular | Mensalidade só da quadra; jogador nunca paga a plataforma | [ADR-0007](decisoes/ADR-0007-monetizar-no-desafio.md) |
| Monólito modular | Um Worker, módulos por domínio, contratos explícitos | [ADR-0008](decisoes/ADR-0008-monolito-modular.md) |
| Greedy + hill-climbing no sorteio | Ponto ótimo custo-benefício validado na pesquisa OSS | [ADR-0003](decisoes/ADR-0003-algoritmo.md) |
| PWA com service worker manual | App de rota única e estático não justifica `next-pwa`/Workbox | [ADR-0004](decisoes/ADR-0004-pwa.md) |

## O pacote `@racha/core`

Regras do pacote (invariantes que todo agente/dev deve preservar):

1. **Puro e determinístico sob injeção de RNG.** Nenhuma função usa `Math.random`
   diretamente — recebem `rng?: () => number`. Testes usam RNG com seed.
2. **Zero dependências de runtime.** Roda em navegador, Node, edge, React Native futuro.
3. **Toda regra de negócio nova nasce aqui com teste** — nunca na UI.

Fluxo de dados do MVP:

```
texto colado ──parser──▶ Player[] ──(edição do usuário)──▶ Player[]
      Player[] + opções ──balancer──▶ Player[][] (times)
      times + vests ──formatter──▶ texto WhatsApp / UI
```

## O app `apps/web`

- **Página única com fluxo em 3 passos** (cola a lista → define os times → resultado),
  mobile-first, pensada para o organizador no celular.
- **Estado em React + localStorage**: as *notas privadas* (nível 1–5 e flag de goleiro
  por nome de jogador) persistem no navegador do organizador — na semana seguinte, colar
  a lista já recupera as notas. Esse é o começo da retenção, sem exigir conta.
- Compartilhamento: `navigator.clipboard` + deep link `https://wa.me/?text=…`.
- **PWA**: manifest em `app/manifest.ts`, service worker manual em `public/sw.js`
  (network-first nas navegações, cache-first com revalidação nos assets) registrado por
  `components/service-worker-registration.tsx`. Ícones gerados por `npm run icons`
  (`scripts/generate-icons.mjs`, sem dependências). Detalhes no [ADR-0004](decisoes/ADR-0004-pwa.md).

## Arquitetura alvo do desafio

> Base pronta (T01 a T04); módulos entram nas próximas tasks. Ordem em [06-plano-desafio.md](06-plano-desafio.md);
> motivos no [ADR-0008](decisoes/ADR-0008-monolito-modular.md).

```
                    navegador (PWA)
                          │ mesma origem
               ┌──────────▼───────────┐
               │ apps/api (um Worker) │── estáticos de apps/web
               │ /api/*  /q/*  /r/*   │── AbacatePay (só a mensalidade)
               └──────────┬───────────┘
                     packages/db ── D1

packages/contracts ◄── apps/web e apps/api
packages/core      ◄── apps/web e apps/api (sem rede, sem banco)
```

**Direção das dependências:** `web → contracts, core` · `api → contracts, core, db` ·
`core`, `contracts` e `db` não dependem dos apps. A web nunca importa `db`.

### Módulos e donos dos dados

| Módulo | Responsabilidade | Tabelas |
|---|---|---|
| `identity` | Login do dono da quadra | tabelas do better-auth |
| `arenas` | Quadras, funcionamento, preços e página pública | `arenas`, `courts`, `opening_hours`, `price_rules` |
| `bookings` | Disponibilidade, reservas e horários fixos | `bookings`, `booking_slots`, `recurring_bookings` |
| `rachas` | Lista de presença de uma reserva | `rachas`, `attendances` |
| `billing` | Mensalidade da quadra | `purchases`, `entitlements`, `webhook_events` |
| `events` | Métricas sem dado pessoal | `usage_events` |

O Pix do **aluguel** pertence a `bookings` e usa a chave da quadra. O Pix da
**mensalidade** pertence a `billing` e é a nossa receita. Não compartilham código nem tabela.

**Estados da reserva:** `solicitada → confirmada → concluida`, ou `recusada`, `cancelada` e
`expirada`. `solicitada` segura o horário por tempo limitado; `recusada`, `cancelada` e
`expirada` liberam os blocos.

### Contratos da API

| Rota | Acesso | Módulo |
|---|---|---|
| `GET /api/health` | público | — |
| `GET /api/health/payments` (para o [monitor](operacao.md), fora do contrato) | público | — |
| `/api/auth/*` | público | `identity` |
| `GET, POST /api/arenas` | conta | `arenas` |
| `GET, PATCH /api/arenas/:id` | dono da quadra | `arenas` |
| `POST /api/arenas/:id/courts` | dono da quadra | `arenas` |
| `PATCH, DELETE /api/courts/:id` | dono da quadra | `arenas` |
| `POST /api/arenas/:id/publish` | dono + mensalidade ativa | `arenas` |
| `GET /api/public/arenas/:slug` | público | `arenas` |
| `GET /api/public/arenas/:slug/availability` | público | `bookings` |
| `POST /api/public/arenas/:slug/bookings` | público, com limite | `bookings` |
| `GET /api/public/bookings/:token` | quem tem o link | `bookings` |
| `POST /api/public/bookings/:token/cancel` | quem tem o link | `bookings` |
| `GET, POST /api/arenas/:id/bookings` | dono da quadra | `bookings` |
| `PATCH /api/bookings/:id` | dono da quadra | `bookings` |
| `POST /api/arenas/:id/recurring-bookings` | dono da quadra | `bookings` |
| `DELETE /api/recurring-bookings/:id` | dono da quadra | `bookings` |
| `POST, PATCH /api/public/bookings/:token/racha` | quem reservou | `rachas` |
| `GET /api/public/rachas/:token` | quem tem o link | `rachas` |
| `PUT /api/public/rachas/:token/attendance` | quem tem o link + aparelho | `rachas` |
| `POST /api/billing/purchases` | dono da quadra | `billing` |
| `GET /api/billing/purchases/:id` | dono da compra | `billing` |
| `POST /api/billing/webhook` | segredo + assinatura | `billing` |
| `POST /api/events` | público, com limite | `events` |

### Formatos dos contratos

- **Instante:** milissegundos UTC. Data e hora locais (`AAAA-MM-DD`, `HH:MM`) só quando a
  regra é do relógio da quadra. No desafio, todas usam o horário de Brasília.
- **ID e token:** 25 caracteres aleatórios. Cabem no `txid` do Pix.
- **`requestId`:** todo POST que cria algo leva um UUID, para repetir sem duplicar.
- **Dono da compra:** `POST /api/billing/purchases` é conferido pelo `arenaId` do corpo.
- **Banco:** cada módulo da API importa só `@racha/db/<módulo>`. O CI verifica.

### Regras que todo agente preserva

1. **Autorização em middleware**, com teste de acesso entre contas. O D1 não tem RLS.
2. **Notas de jogador não saem do aparelho do organizador.** Nome e telefone de quem
   reservou só aparecem para o dono da quadra. A disponibilidade pública mostra apenas
   livre ou ocupado, com schema próprio.
3. **Dinheiro em centavos inteiros; datas em UTC.** A tela mostra o horário de Brasília.
4. **IDs e tokens aleatórios.** Nada sequencial em URL.
5. **Toda escrita vinda de fora é idempotente.**
6. **O sorteio funciona com a API fora do ar.**

## Evolução planejada (não construir antes da hora)

| Fase | Mudança arquitetural |
|---|---|
| Fase 1 (polimento) | ✅ PWA (manifest + service worker); compartilhar como imagem (canvas/`html-to-image`), analytics de uso |
| Fase 2 (grupos/contas) | Cloudflare Workers (API) + D1 (banco) + **better-auth** (ADR-0006 e ADR-0008); `@racha/core` permanece intacto; nasce `packages/db` com schema e acesso |
| Fase 3 (arena B2B) | Novo app `apps/arena` (painel do dono de quadra) no mesmo monorepo, reusando core e db; cobrança Pix via PSP (ex.: Mercado Pago, Asaas) |
| Fase 4 (marketplace) | Página pública de quadras + vagas avulsas; só então existe backend "de verdade" com jobs |

Critério geral: **cada fase só adiciona infraestrutura quando a anterior prova demanda.**

## Qualidade

- Testes: Vitest no core (`npm test`). Regra: parser e balancer têm teste para cada
  formato/invariante novo.
- Build de produção: `npm run build` (Next). CI (GitHub Actions) entra na Fase 1.
- TypeScript `strict` em todos os pacotes (config compartilhada em `tsconfig.base.json`).
