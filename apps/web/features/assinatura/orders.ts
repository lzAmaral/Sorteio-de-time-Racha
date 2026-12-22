import type { BillingPlan, Purchase } from "@racha/contracts";

/*
 * As compras começadas neste aparelho, para recarregar, trocar de aplicativo ou repetir um
 * envio sem criar outra cobrança. O código Pix e a situação não ficam aqui: vêm sempre do
 * servidor, o único que sabe se foi paga.
 *
 * Uma por plano: quem troca de plano e volta encontra a cobrança que já existia.
 */

export interface Order {
  plan: BillingPlan;
  /** A mesma em toda repetição do envio. */
  requestId: string;
  /** Nulo até a API responder. */
  purchaseId: string | null;
  /** Prazo da quadra antes desta compra. */
  paidUntilBefore: number | null;
  createdAt: number;
}

interface Saved {
  orders: Partial<Record<BillingPlan, Order>>;
  /** O plano que a tela de pagamento mostrava. Nulo enquanto a pessoa escolhe. */
  current: BillingPlan | null;
}

/** Mude a versão se o formato mudar: o que estava guardado é ignorado. */
const PREFIX = "racha:assinatura:v1:";

/** O Pix vale 1 hora. Depois de um dia, a compra já se resolveu e o painel mostra o prazo. */
const MAX_AGE_MS = 24 * 60 * 60_000;

/** Para quando o navegador não deixa gravar: vale enquanto a página estiver aberta. */
const memory = new Map<string, string>();

function read(arenaId: string): Saved {
  const key = PREFIX + arenaId;
  try {
    const text = memory.get(key) ?? window.localStorage.getItem(key);
    const saved = text ? (JSON.parse(text) as Saved) : null;
    if (saved?.orders) {
      const recent = Object.entries(saved.orders).filter(
        ([, order]) => Date.now() - order.createdAt < MAX_AGE_MS,
      );
      return { ...saved, orders: Object.fromEntries(recent) };
    }
  } catch {
    // Sem acesso ao armazenamento, ou conteúdo estragado: começa vazio.
  }
  return { orders: {}, current: null };
}

function write(arenaId: string, saved: Saved): void {
  const key = PREFIX + arenaId;
  const text = JSON.stringify(saved);
  try {
    window.localStorage.setItem(key, text);
    memory.delete(key);
  } catch {
    memory.set(key, text);
  }
}

function save(arenaId: string, order: Order): Order {
  const { orders } = read(arenaId);
  write(arenaId, { orders: { ...orders, [order.plan]: order }, current: order.plan });
  return order;
}

/** A compra que estava na tela quando a pessoa saiu. */
export function currentOrder(arenaId: string): Order | null {
  const { orders, current } = read(arenaId);
  return (current && orders[current]) || null;
}

/** Volta a escolher o plano, sem esquecer as cobranças que já existem. */
export const leaveOrder = (arenaId: string) =>
  write(arenaId, { ...read(arenaId), current: null });

/** Depois de paga: a próxima compra é outra. */
export const clearOrders = (arenaId: string) =>
  write(arenaId, { orders: {}, current: null });

/**
 * O servidor já confirmou o pagamento? O prazo que aumentou também vale: a pessoa pode ter
 * pago o código do outro plano, ou um que tinha vencido.
 */
export const isPaid = (order: Order, { status, paidUntil }: Purchase): boolean =>
  status === "paga" || (paidUntil ?? 0) > (order.paidUntilBefore ?? 0);

/**
 * A compra deste plano, pronta para pagar. Aproveita a que já existe e só começa outra se o
 * servidor disser que ela acabou sem pagamento.
 *
 * Pode ser repetida depois de qualquer falha: a `requestId` é gravada antes do envio, então
 * a repetição leva a mesma. `fetchPurchase` consulta a compra ou, sem `purchaseId`, a cria.
 */
export async function openPurchase(
  { arenaId, plan, paidUntil }: { arenaId: string; plan: BillingPlan; paidUntil: number | null },
  fetchPurchase: (order: Order) => Promise<Purchase>,
): Promise<{ order: Order; purchase: Purchase }> {
  const known = read(arenaId).orders[plan];
  if (known) {
    const purchase = await fetchPurchase(known);
    if (purchase.status === "pendente" || isPaid(known, purchase)) return opened(known, purchase);
  }
  // Durante a consulta, outra aba pode ter começado a nova: vale a dela.
  const latest = read(arenaId).orders[plan];
  const order =
    latest && latest.requestId !== known?.requestId
      ? latest
      : save(arenaId, {
          plan,
          requestId: crypto.randomUUID(),
          purchaseId: null,
          paidUntilBefore: paidUntil,
          createdAt: Date.now(),
        });
  return opened(order, await fetchPurchase(order));

  function opened(order: Order, purchase: Purchase) {
    return { order: save(arenaId, { ...order, purchaseId: purchase.id }), purchase };
  }
}
