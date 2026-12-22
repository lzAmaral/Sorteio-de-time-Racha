import type { BillingPlan, Purchase } from "@racha/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A proteção contra cobrança repetida é da tela da mensalidade, mas é testada aqui, contra um
 * servidor de mentira com as regras do nosso: a mesma `requestId` devolve a mesma compra.
 */
const source = ts.transpileModule(
  readFileSync(join(import.meta.dirname, "../../web/features/assinatura/orders.ts"), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

interface Order {
  plan: BillingPlan;
  requestId: string;
  purchaseId: string | null;
  paidUntilBefore: number | null;
}
interface Orders {
  currentOrder(arenaId: string): Order | null;
  leaveOrder(arenaId: string): void;
  clearOrders(arenaId: string): void;
  isPaid(order: Order, purchase: Purchase): boolean;
  openPurchase(
    input: { arenaId: string; plan: BillingPlan; paidUntil: number | null },
    fetchPurchase: (order: Order) => Promise<Purchase>,
  ): Promise<{ order: Order; purchase: Purchase }>;
}

const DAY = 24 * 60 * 60_000;
let storage: Map<string, string>;
let blocked: boolean;
let purchases: Map<string, Purchase>;
/** Prazo da quadra no servidor. */
let paidUntil: number | null;
/** Roda depois de o servidor processar e antes de a resposta chegar. */
let interfere: (() => void) | undefined;

/** Abre a página: a memória dela começa vazia, e o aparelho guarda o que já tinha. */
function openPage(): Orders {
  const exports = {} as Orders;
  const localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (blocked) throw new Error("QuotaExceededError");
      storage.set(key, value);
    },
  };
  runInNewContext(source, { exports, window: { localStorage }, crypto, Date });
  return exports;
}

async function server({ requestId, purchaseId, plan }: Order): Promise<Purchase> {
  let purchase = [...purchases.entries()].find(
    ([key, { id }]) => key === requestId || id === purchaseId,
  )?.[1];
  if (!purchase) {
    purchase = {
      id: `compra-${purchases.size + 1}`,
      arenaId: "a",
      plan,
      amountCents: 1,
      status: "pendente",
      pixCode: "codigo",
      expiresAt: 0,
      paidAt: null,
      paidUntil: null,
    };
    purchases.set(requestId, purchase);
  }
  interfere?.();
  return { ...purchase, paidUntil };
}

const change = (id: string, status: Purchase["status"]) => {
  for (const purchase of purchases.values()) if (purchase.id === id) purchase.status = status;
};

const open = (page: Orders, plan: BillingPlan = "mensal") =>
  page.openPurchase({ arenaId: "a", plan, paidUntil }, server);

beforeEach(() => {
  storage = new Map();
  blocked = false;
  purchases = new Map();
  paidUntil = null;
  interfere = undefined;
});

afterEach(() => void vi.useRealTimers());

describe("uma cobrança por intenção", () => {
  it("dois toques, ou duas abas, levam a mesma requestId", async () => {
    const [first, second] = await Promise.all([open(openPage()), open(openPage())]);
    expect(first.purchase.id).toBe(second.purchase.id);
    expect(purchases.size).toBe(1);
  });

  it("resposta perdida e página recarregada: repetir devolve a que o servidor criou", async () => {
    interfere = () => {
      throw new Error("caiu");
    };
    await expect(open(openPage())).rejects.toThrow("caiu");
    interfere = undefined;
    const page = openPage();
    expect(page.currentOrder("a")).toMatchObject({ plan: "mensal", purchaseId: null });
    await open(page);
    expect(purchases.size).toBe(1);
  });

  it("recarregar encontra a compra que estava na tela", async () => {
    const { purchase } = await open(openPage());
    expect(openPage().currentOrder("a")).toMatchObject({ purchaseId: purchase.id });
  });

  it("trocar de plano e voltar encontra a cobrança que já existia", async () => {
    const page = openPage();
    const { purchase: first } = await open(page, "mensal");
    page.leaveOrder("a");
    expect(page.currentOrder("a")).toBeNull();
    await open(page, "trimestral");
    page.leaveOrder("a");
    expect((await open(page, "mensal")).purchase.id).toBe(first.id);
    expect(purchases.size).toBe(2);
  });

  it("sem poder gravar no aparelho, vale enquanto a página estiver aberta", async () => {
    blocked = true;
    const page = openPage();
    await open(page);
    await open(page);
    expect(purchases.size).toBe(1);
  });

  it("as quadras não se misturam", async () => {
    const page = openPage();
    await open(page);
    expect(page.currentOrder("b")).toBeNull();
  });
});

describe("outra cobrança só quando a anterior acabou", () => {
  it.each(["expirada", "cancelada", "reembolsada"] as const)("%s: começa outra", async (status) => {
    const page = openPage();
    const { purchase } = await open(page);
    change(purchase.id, status);
    expect((await open(page)).purchase.id).not.toBe(purchase.id);
    expect(purchases.size).toBe(2);
  });

  it("dois toques em gerar outra criam uma só", async () => {
    const page = openPage();
    change((await open(page)).purchase.id, "expirada");
    await Promise.all([open(page), open(page), open(openPage())]);
    expect(purchases.size).toBe(2);
  });

  it("falhar ao gerar outra e repetir não cria uma terceira", async () => {
    const page = openPage();
    change((await open(page)).purchase.id, "expirada");
    interfere = () => {
      if (purchases.size === 2) throw new Error("caiu");
    };
    await expect(open(page)).rejects.toThrow("caiu");
    interfere = undefined;
    await open(page);
    expect(purchases.size).toBe(2);
  });

  it("paga depois de vencer: devolve a paga, sem cobrar de novo", async () => {
    const page = openPage();
    const { purchase } = await open(page);
    change(purchase.id, "paga");
    paidUntil = 1_000;
    const again = await open(page);
    expect(again.purchase).toMatchObject({ id: purchase.id, status: "paga" });
    expect(purchases.size).toBe(1);
  });

  it("vencida, mas a quadra foi paga por outro caminho: não cobra de novo", async () => {
    const page = openPage();
    change((await open(page)).purchase.id, "expirada");
    paidUntil = 1_000;
    const { order, purchase } = await open(page);
    expect(page.isPaid(order, purchase)).toBe(true);
    expect(purchases.size).toBe(1);
  });

  it("depois de paga, a renovação é outra compra", async () => {
    const page = openPage();
    change((await open(page)).purchase.id, "paga");
    page.clearOrders("a");
    await open(page);
    expect(purchases.size).toBe(2);
  });

  it("esquece a compra de ontem", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: DAY });
    await open(openPage());
    vi.setSystemTime(2 * DAY);
    expect(openPage().currentOrder("a")).toBeNull();
  });
});

describe("pagamento confirmado", () => {
  it("só com a resposta do servidor: situação paga ou prazo maior que o de antes", async () => {
    paidUntil = 1_000;
    const page = openPage();
    const { order, purchase } = await open(page);
    expect(page.isPaid(order, purchase)).toBe(false);
    expect(page.isPaid(order, { ...purchase, status: "paga" })).toBe(true);
    // O código do outro plano, que a pessoa já tinha copiado, foi pago.
    expect(page.isPaid(order, { ...purchase, paidUntil: 2_000 })).toBe(true);
    expect(page.isPaid(order, { ...purchase, status: "expirada" })).toBe(false);
  });
});
