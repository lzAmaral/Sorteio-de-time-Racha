# Operação

O que fazer para ser avisado de um problema, como guardar e recuperar os dados, e quanto cada limite
deixa passar.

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

## Cópia de segurança

| O que aconteceu | O que usar |
|---|---|
| Dado apagado ou alterado por engano, há poucos dias | Time Travel, da Cloudflare: volta o banco a qualquer minuto dos últimos 7 dias (30 no plano pago). Já vem ligado |
| Banco excluído, conta da Cloudflare perdida, ou erro mais antigo que isso | a cópia guardada fora da Cloudflare |

### Fazer a cópia

**Uma vez por semana e antes de mexer no banco à mão:**

```bash
npm run backup -- --remote                        # guarda em ~/VaiTerRacha-backups
npm run backup -- --remote --pasta /Volumes/HD    # ou em outra pasta
```

O comando restaura a cópia em um banco temporário e só guarda se as linhas baterem. Enquanto copia,
o banco não responde a outras consultas: são segundos, mas prefira um horário sem movimento.

O arquivo tem nome e telefone de clientes e os links das reservas. Não mande para ninguém nem
guarde em pasta compartilhada. Dentro de um repositório o comando recusa, porque este é público. As
cópias com mais de 30 dias são apagadas quando você faz uma nova na mesma pasta.

Para consultar uma cópia sem mexer em nada:

```bash
sqlite3 :memory: ".read vaiterracha-producao-2027-01-05T1200Z.sql" "SELECT name, city FROM arenas"
```

### Voltar no tempo

**Desfaz tudo o que aconteceu depois do minuto escolhido, em todas as quadras.** Para recuperar
poucos registros, consulte uma cópia e grave só eles.

```bash
npm exec --workspace=@racha/api -- wrangler d1 time-travel restore DB --timestamp=2027-01-05T14:30:00-03:00
```

O comando mostra o `bookmark` de antes da volta. Guarde: `time-travel restore DB --bookmark=…`
desfaz a volta.

### Restaurar a cópia em um banco novo

1. Crie o banco e copie o `database_id` que aparece para `apps/api/wrangler.jsonc`. Se o antigo
   ainda existir, use outro nome aqui e em `database_name`:

   ```bash
   npm exec --workspace=@racha/api -- wrangler d1 create vaiterracha --location enam --update-config=false
   ```

2. Restaure no banco **vazio**, com o caminho completo do arquivo. A cópia já traz a estrutura:

   ```bash
   npm exec --workspace=@racha/api -- wrangler d1 execute DB --remote --file ~/VaiTerRacha-backups/ARQUIVO.sql
   ```

3. Publique (README, "Publicando"). O deploy aplica as migrations mais novas que a cópia. Em uma
   conta nova da Cloudflare, grave também os segredos do Google e da AbacatePay.

O que aconteceu depois da cópia não volta. Confira no painel da AbacatePay quem pagou de lá para cá
e libere com `npm run liberar`; avise os donos para conferirem a agenda.

Ensaiado em 23/12/2026 com 20 mil linhas de teste, em um D1 local: as tabelas e os índices voltaram
idênticos, em 6 segundos. Os passos 1 e 3 e a volta no tempo não foram ensaiados.

## Limites

### Por aparelho, por minuto

Ficam em `ratelimits`, no `apps/api/wrangler.jsonc`. Para mudar, troque o `limit` e publique. IPv4
conta inteiro; IPv6, pelos primeiros 64 bits. Muita gente divide o mesmo IPv4 (operadora, Wi-Fi da
quadra), então os números são de um grupo, e não de uma pessoa.

| Limite | Por minuto | Motivo |
|---|---|---|
| `RATE_LIMIT_READ` | 600 | 30 pessoas na mesma rede, com 10 consultas cada, usam metade |
| `RATE_LIMIT_WRITE` | 120 | 30 pessoas confirmando presença juntas, com folga para mudar de ideia |
| `RATE_LIMIT_BULK` | 20 | quadra, reserva manual e horário fixo do dono gravam muitas linhas por vez |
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
| Pedidos em 24 horas, por telefone na mesma quadra | 12 | `MAX_PER_DAY`, idem | conta os cancelados: quem pede e cancela sem parar também para |
| Pedidos em 24 horas, por quadra | 300 | idem | cinco quadras lotadas, 16 horas por dia, dão 80 |
| Horários fixos criados em 24 horas, por quadra | 60 | idem | cabe o cadastro de todos os mensalistas no primeiro dia; conta os excluídos |
| Duração de um horário fixo | 4 horas | `MAX_RECURRING_MINUTES`, em `packages/contracts/src/bookings.ts` | um ano dele grava 2,2 mil linhas, contando criar e excluir |
| Páginas de quadra, por conta | 5 | `MAX_ARENAS`, em `packages/contracts/src/arenas.ts` | rede pequena cabe; ninguém enche o banco com uma conta só |
| Códigos Pix esperando pagamento, por quadra | 5 | `MAX_PENDING_PURCHASES`, em `modules/billing/purchases.ts` | os dois planos, com sobra para quem fecha a tela e volta |
| Visitas contadas por hora, no site todo | 500 | `MAX_CLIENT_EVENTS_PER_HOUR`, em `modules/events/index.ts` | protege a cota de gravação do banco |

Nos limites de espera, pedido respondido, cancelado ou vencido abre vaga na hora; nos de 24 horas,
não. Reserva que o dono lança não tem limite.

### Alguém encheu a agenda de uma quadra

A página para em 40 pedidos e manda os clientes para o WhatsApp. O dono recusa os falsos na agenda
ou espera o prazo (1 hora, se ele não mudou), e continua lançando reservas à mão. Se continuar,
tire a página do ar; o dono publica de novo com um toque:

```bash
npm exec --workspace=@racha/api -- wrangler d1 execute DB --remote --command "
  UPDATE arenas SET published_at = NULL WHERE slug = 'endereco-da-quadra'"
```

Se foram 300 em um dia, a página só volta a aceitar 24 horas depois. Para voltar antes, apague os
falsos que não valem mais. **Não tem volta:** troque `DELETE` por `SELECT customer_name, status` e
confira a lista antes. Faça também uma cópia de segurança.

```bash
npm exec --workspace=@racha/api -- wrangler d1 execute DB --remote --command "
  DELETE FROM bookings WHERE arena_id = (SELECT id FROM arenas WHERE slug = 'endereco-da-quadra')
    AND origin = 'online' AND paid_at IS NULL
    AND (status IN ('cancelada', 'recusada', 'expirada')
      OR (status = 'solicitada' AND expires_at < unixepoch() * 1000))
    AND id NOT IN (SELECT booking_id FROM rachas)
    AND created_at > (unixepoch() - 86400) * 1000"
```

### O que estes limites não seguram

**Quem pede com o telefone de outra pessoa.** Sem conferir o número, quatro pedidos falsos impedem
a pessoa de reservar pela página naquela quadra até a resposta ou o prazo, e doze, por 24 horas.
Ela ainda reserva pelo WhatsApp. Conferir por SMS custaria por mensagem e tiraria reservas de quem
tem pressa; fica para quando acontecer.

**A cota do plano grátis.** Ela é por dia e vale para todas as quadras juntas: 5 milhões de linhas
lidas e 100 mil gravadas no banco, e 100 mil requisições. Ao acabar, as reservas, a agenda e o login
param até as 21h de Brasília; o sorteio continua. **Um único computador, dentro dos limites, gasta a
leitura em cerca de meia hora** (abrir a página de uma quadra lê umas 250 linhas) **ou a gravação em
cerca de 5 minutos** (com conta de dono, criando e excluindo horários fixos).

O Workers Paid (US$ 5 por mês) troca a cota diária por uma mensal, de 25 bilhões de linhas lidas e 50
milhões gravadas, e nada para quando ela acaba: cobra US$ 1 por milhão gravado a mais. O mesmo
computador, ligado sem parar com uma conta, levaria cerca de uma semana para gravar os 50 milhões, e
depois disso custaria uns US$ 7 por dia. **Recomendação: assinar antes da primeira quadra pagante e ligar o aviso
de gasto** (painel da Cloudflare, **Notifications → Add → Usage Based Billing**).

Com domínio próprio, dá para somar a regra gratuita de limite do WAF, que barra antes do Worker.
Não ligue o Rocket Loader: a CSP bloqueia os scripts dele.
