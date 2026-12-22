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
npm test          # testes do domínio e do Worker
npm run typecheck
npm run build     # gera o site estático em apps/web/out
```

Para rodar como em produção, com site e API no mesmo endereço:

```bash
npm run build     # o Worker serve o site já gerado
npm run dev:api   # http://localhost:8787, API em /api/health
```

Mudou algo em `apps/web`? Rode `npm run build` de novo. Mudança em `apps/api` recarrega
sozinha.

Requisitos: Node 22.19 ou mais novo (repo usa npm workspaces).

## Publicando

Um único Cloudflare Worker, `vaiterracha`, serve o site e a API
([ADR-0008](docs/decisoes/ADR-0008-monolito-modular.md)). Todo push na `master` publica
sozinho depois que o CI passa. Sem o segredo `CLOUDFLARE_API_TOKEN`, o job de deploy
termina com um aviso e não publica nada.

Configuração no GitHub, em **Settings → Secrets and variables → Actions**:

| Nome | Tipo | Para quê |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | segredo | Token com a permissão **Edit Cloudflare Workers**, restrito a esta conta |
| `CLOUDFLARE_ACCOUNT_ID` | segredo | ID da conta. Opcional se o token só enxerga uma |
| `NEXT_PUBLIC_SITE_URL` | variável | Endereço público usado no link canônico e na prévia do WhatsApp. Sem ela, vale `https://vaiterracha.app` |

Para publicar da sua máquina:

```bash
npm exec --workspace=@racha/api -- wrangler login   # só na primeira vez
NEXT_PUBLIC_SITE_URL=https://endereco-publico npm run deploy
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
packages/core   # domínio puro: parser da lista, sorteio equilibrado, formatação p/ WhatsApp
apps/web        # Next.js 15 + Tailwind 4 — fluxo de 3 passos
apps/api        # Cloudflare Worker (Hono): serve o site estático e a API
docs/           # visão de produto, negócio, arquitetura, algoritmo, roadmap, ADRs e pesquisa
```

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

## Por que existe

O mercado B2C de apps de pelada é saturado e grátis; donos de quadra pagam R$ 97–250/mês
por sistemas que só fazem agenda. Este projeto usa o sorteio grátis como aquisição e mira
o B2B: um painel para arenas que **gerencia o racha e garante o pagamento por jogador** —
ciclo que ninguém fecha no Brasil hoje. Detalhes na [pesquisa](docs/pesquisa/01-mercado.md).

## Licença

[MIT](LICENSE) © 2026 Luiz Amaral
