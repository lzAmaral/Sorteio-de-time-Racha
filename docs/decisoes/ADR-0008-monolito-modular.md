# ADR-0008 — Monólito modular com contratos, em um único Worker

- **Status:** proposta (22/12/2026) — vale quando este documento entrar na `master`.
  Substitui o item 1 (Pages) do ADR-0006 e adia o uso de Durable Objects previsto nele.
- **Contexto:** vários agentes de código vão trabalhar ao mesmo tempo. O que gera conflito
  é arquivo compartilhado e contrato implícito. Hoje a UI inteira vive em
  `sorteio-flow.tsx`, com 817 linhas. A página de cada quadra (`/q/:slug`) e o link de
  presença (`/r/:token`) são rotas dinâmicas, que o export estático não gera sozinho.
- **Decisão:**
  1. **Um Worker serve tudo:** arquivos estáticos do Next, `/api/*`, `/q/*` e `/r/*`. Mesma origem,
     sem CORS, um deploy e um rollback.
  2. **Módulos por domínio, não por camada.** Cada um tem pasta própria na API e na web.
  3. **`packages/contracts` é a única ponte entre web e API** (schemas Zod). Contrato muda
     em PR próprio, antes da implementação.
  4. **Um módulo não lê tabela de outro.** Usa a função pública exportada no `index.ts`
     do módulo dono. O CI verifica os imports.
  5. **Schema e migrations têm um dono por vez.** O schema inicial nasce completo na T02.
  6. **O banco impede reserva dupla.** Cada reserva ocupa blocos de 30 minutos com chave
     única `(quadra, início)`, gravados na mesma transação. Duas pessoas no mesmo horário:
     uma consegue, a outra recebe `409`. Não depende de checagem na tela nem de
     Durable Object.
- **Alternativas rejeitadas:** microsserviços (custo operacional sem ganho nesta escala);
  API e site em deploys separados (CORS e cookies entre origens); WebSocket agora.
- **Gatilhos de revisão:** Durable Object quando atualizar por consulta periódica pesar em custo ou
  atraso percebido; Postgres quando houver conciliação de pagamento de terceiros.
- **Consequências:** o app web segue estático e o core segue puro. A T02 bloqueia as
  demais tasks de backend, em troca de paralelismo real depois dela.
