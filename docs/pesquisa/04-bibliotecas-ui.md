# Pesquisa — Bibliotecas de UI

> Levantamento de 22/12/2026. Pesos em KB gzip, medidos em protótipos mínimos. Falta testar
> em aparelho real, com 4G ruim e leitor de tela.

Mantemos Next 15, Tailwind 4 e shadcn sobre Base UI. Entram poucos pacotes:

| Necessidade | Escolha | Peso | Descartado |
|---|---|---|---|
| Dia, quadra, horário, duração | `radio` nativo estilizado + rolagem CSS | 0 | ToggleGroup, Embla, react-day-picker |
| Folha inferior | `drawer` do shadcn (Base UI) | 29, sob demanda | vaul, sem manutenção |
| Formulário público | HTML + `field`; telefone formatado ao sair do campo | ~0 | máscaras de 30 KB ou mais |
| Formulários do painel | React Hook Form + Zod | ~40 | TanStack Form |
| Agenda do dono | CSS Grid + regras do `@racha/core` | 0 | FullCalendar, Schedule-X, react-big-calendar (49 a 79) |
| Desfazer | `toast` do shadcn (Base UI) | 17, só no painel | sonner |
| QR do Pix | uqr | 4, sob demanda | qrcode.react, react-qr-code |
| Dados | SWR | 5 | TanStack Query |
| Animação | CSS + tw-animate-css | 0 | motion (46 a 58) |

**Agenda à mão:** nas agendas prontas, a visão por quadra é recurso pago, e a mesma quadra
nunca tem reservas sobrepostas. A grade fica simples.

## Orçamento da página de reserva

**Até 145 KB de JavaScript inicial.** O piso medido é 127 KB. Folha inferior e QR carregam
sob demanda. Zod, React Hook Form e toast não entram na página pública: de
`packages/contracts`, ela usa só `import type`.

## Regras de interação

1. Alvo de toque de pelo menos 44×44 px, ação principal fixa embaixo, campos com fonte de 16 px.
2. Resposta visual em até 200 ms. Ao enviar, trava o botão e mantém o texto visível.
3. Confirmar envia na hora. Recusar e cancelar esperam 5 s com "desfazer" antes de enviar.
4. Erro nunca apaga o que a pessoa digitou. Em `409`, atualiza os horários e sugere vizinhos.
5. No Pix, "Copiar código" vem antes do QR. Valor e aviso de confirmação sempre visíveis.

**Next:** ficar na 15.5 durante o desafio e migrar logo depois. As correções de segurança
da versão 15 terminam em 31/01/2027, segundo o levantamento.
