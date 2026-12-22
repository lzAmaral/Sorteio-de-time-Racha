# Operação

O que fazer para ser avisado de um problema, e quanto cada limite deixa passar.

## Alerta no celular

Dois endereços públicos dizem se está tudo bem, sem mostrar dado de ninguém:

| Endereço | Fora do normal quer dizer |
|---|---|
| `/api/health` | o site ou a API caiu |
| `/api/health/payments` | `503`: há pagamento parado. `500`: o banco não responde |

Quem avisa é o [UptimeRobot](https://uptimerobot.com): grátis para até 50 endereços, confere a
cada 5 minutos, permite uso comercial e notifica pelo app.

1. Crie a conta em uptimerobot.com e instale o app **UptimeRobot** no celular, com a mesma conta.
2. No app, permita as notificações. No iPhone, ligue também o alerta crítico, que toca no silencioso.
3. No site, **New monitor → HTTP**, URL `https://endereco-publico/api/health`, a cada 5 minutos,
   avisando por e-mail e pelo app.
4. Repita com `https://endereco-publico/api/health/payments`.
5. Teste: mude a URL de um deles para `https://endereco-publico/api/nada`, espere o aviso chegar
   e desfaça.

### Chegou aviso de pagamento parado

Há uma entrega da AbacatePay sem processar há mais de 10 minutos ou uma compra paga sem
período. O cliente pode ter pagado e continuar sem página. Veja qual é:

```bash
npm exec --workspace=@racha/api -- wrangler d1 execute DB --remote --command "
  SELECT id, event, charge_id, datetime(received_at / 1000, 'unixepoch') AS recebido_utc
    FROM webhook_events WHERE processed_at IS NULL;
  SELECT id, arena_id, charge_id FROM purchases p WHERE status = 'paga'
    AND NOT EXISTS (SELECT 1 FROM entitlements e WHERE e.purchase_id = p.id)"
```

A AbacatePay repete a entrega por até 18 horas, e o aviso some sozinho quando ela passa. Se não
passar, procure a cobrança (`charge_id`) no painel da AbacatePay. Se foi paga e a quadra está sem
período, libere com `npm run liberar` (README, "Mensalidade"). Se foi devolvida, confira se o
período saiu. Depois de resolver à mão, encerre o aviso:

```bash
# Entrega sem processar
npm exec --workspace=@racha/api -- wrangler d1 execute DB --remote --command "
  UPDATE webhook_events SET processed_at = unixepoch() * 1000 WHERE id = 'ID_DA_ENTREGA'"

# Compra paga sem período: liga a ela o período que você liberou
npm exec --workspace=@racha/api -- wrangler d1 execute DB --remote --command "
  UPDATE entitlements SET purchase_id = 'ID_DA_COMPRA' WHERE id = (SELECT id FROM entitlements
    WHERE arena_id = 'ID_DA_ARENA' AND purchase_id IS NULL ORDER BY created_at DESC LIMIT 1)"
```

O alerta não vê entrega recusada por segredo errado (`401`): ela não é gravada, e aparece só no
painel da AbacatePay. Nesse caso, o pagamento é liberado pela conferência automática, a cada 5 minutos.

## Limites

### Por aparelho, por minuto

Ficam em `ratelimits`, no `apps/api/wrangler.jsonc`. Para mudar, troque o `limit` e publique. IPv4
conta inteiro; IPv6, pelos primeiros 64 bits. Muita gente divide o mesmo IPv4 (operadora, Wi-Fi da
quadra), então os números são de um grupo, e não de uma pessoa.

| Limite | Por minuto | Motivo |
|---|---|---|
| `RATE_LIMIT_READ` | 600 | 30 pessoas na mesma rede, com 10 consultas cada, usam metade |
| `RATE_LIMIT_WRITE` | 120 | 30 pessoas confirmando presença juntas, com folga para mudar de ideia |
| `RATE_LIMIT_BOOKING` | 10 | em um grupo, uma ou duas pessoas pedem o horário |
| `RATE_LIMIT_LOGIN` | 20 | entrar gasta 2; dá 10 entradas |
| `RATE_LIMIT_PURCHASE` | 10 | o dono compra uma vez por mês |
| `RATE_LIMIT_EVENT` | 30 | cada visita à oferta manda 1 |

A Cloudflare conta por data center e com atraso: o limite segura disparo em série, não é exato.
Medido no ar em 22/12/2026, no de 20 por minuto: de 60 tentativas na mesma conexão, 19 passaram; de
30 em conexões novas, passaram todas. Quem garante contra encher a agenda são os limites do banco,
abaixo. O webhook da AbacatePay fica de fora. Se o recurso falhar, a API segue sem ele.

### Gravados no banco

São exatos, inclusive com pedidos simultâneos.

| Limite | Valor | Onde | Motivo |
|---|---|---|---|
| Pedidos sem resposta, por telefone na mesma quadra | 4 | `MAX_PENDING`, em `modules/bookings/slots.ts` | dois rachas por semana, para esta semana e a próxima |
| Pedidos sem resposta, por telefone no total | 6 | idem | os dois da semana em mais uma quadra, enquanto a primeira não responde |
| Pedidos sem resposta, por quadra | 40 | idem | mais do que o dono recebe em um prazo de resposta, e ainda dá para recusar à mão |
| Páginas de quadra, por conta | 5 | `MAX_ARENAS`, em `packages/contracts/src/arenas.ts` | rede pequena cabe; ninguém enche o banco com uma conta só |
| Códigos Pix esperando pagamento, por quadra | 5 | `MAX_PENDING_PURCHASES`, em `modules/billing/purchases.ts` | os dois planos, com sobra para quem fecha a tela e volta |
| Visitas contadas por hora, no site todo | 500 | `MAX_CLIENT_EVENTS_PER_HOUR`, em `modules/events/index.ts` | protege a cota de gravação do banco |

Pedido respondido, cancelado ou vencido abre vaga na hora. Reserva que o dono lança não tem limite.

### Alguém encheu a agenda de uma quadra

A página para em 40 pedidos e manda os clientes para o WhatsApp. O dono recusa os falsos na agenda
ou espera o prazo (1 hora, se ele não mudou), e continua lançando reservas à mão. Se continuar,
tire a página do ar; o dono publica de novo com um toque:

```bash
npm exec --workspace=@racha/api -- wrangler d1 execute DB --remote --command "
  UPDATE arenas SET published_at = NULL WHERE slug = 'endereco-da-quadra'"
```

### O que estes limites não seguram

A cota do plano grátis da Cloudflare é por dia: 5 milhões de linhas lidas e 100 mil gravadas no
banco, e 100 mil requisições. Abrir a página de uma quadra lê cerca de 250 linhas, então **um único
computador, dentro do limite, gasta a leitura do dia em cerca de meia hora**, e as reservas param
até as 21h de Brasília. O sorteio continua. O Workers Paid (US$ 5 por mês) troca a cota diária por
uma mensal de 25 bilhões de linhas lidas e 50 milhões gravadas, que esse mesmo computador não gasta
nem ligado o mês inteiro. **Recomendação: assinar antes da primeira quadra pagante.**

Com domínio próprio, dá para somar a regra gratuita de limite do WAF, que barra antes do Worker.
Não ligue o Rocket Loader: a CSP bloqueia os scripts dele.
