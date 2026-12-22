import type { Arena, BillingPlan, Purchase } from "@racha/contracts";
import { useEffect, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import type { SWRConfiguration } from "swr";
import { usePanel } from "@/features/quadra/panel";
import { api, isApiError } from "@/lib/api";
import { currentOrder, isPaid, leaveOrder, openPurchase } from "./orders";
import type { Order } from "./orders";

/** O servidor consulta a AbacatePay a cada 15 segundos; o aviso dela chega antes disso. */
const POLL_MS = 5_000;

const purchaseKey = (id: string) => ["compra", id] as const;

const getPurchase = (id: string) => api("GET /api/billing/purchases/:id", { params: { id } });

const fetchPurchase = ({ purchaseId, requestId, plan }: Order, arenaId: string) =>
  purchaseId
    ? getPurchase(purchaseId)
    : api("POST /api/billing/purchases", { body: { requestId, arenaId, plan } });

/** Com a tela escondida, o SWR não consulta; ao voltar, consulta na hora. */
const POLLING: SWRConfiguration<Purchase, unknown> = {
  refreshInterval: (latest) => (!latest || latest.status === "pendente" ? POLL_MS : 0),
  focusThrottleInterval: 0,
  // O intervalo para no primeiro erro, e a espera padrão cresce até minutos.
  onErrorRetry: (error, _key, _config, revalidate, { retryCount }) => {
    if (isApiError(error, "unauthenticated", "not_found")) return;
    setTimeout(() => {
      if (document.visibilityState === "visible") void revalidate({ retryCount });
    }, POLL_MS);
  },
};

/** A compra em andamento desta quadra: criar, acompanhar e trocar de plano. */
export function usePurchase(arena: Arena) {
  const { reload } = usePanel();
  const { mutate: setPurchase } = useSWRConfig();
  const [order, setOrder] = useState(() => currentOrder(arena.id));
  const [isOpening, setOpening] = useState(false);
  const [failure, setFailure] = useState<unknown>();

  // Sem `purchaseId`, a criação não terminou: a pessoa repete pela escolha do plano.
  const active = order?.purchaseId ? order : null;
  const {
    data: purchase,
    error,
    isValidating,
    mutate,
  } = useSWR<Purchase, unknown>(
    active && purchaseKey(active.purchaseId!),
    ([, id]: ReturnType<typeof purchaseKey>) => getPurchase(id),
    POLLING,
  );

  // Sem sessão, o painel mostra a entrada nesta mesma tela, e a compra continua guardada.
  const signedOut = isApiError(failure ?? error, "unauthenticated");
  useEffect(() => {
    // `reload` fica fora das dependências: muda a cada desenho.
    if (signedOut) reload();
  }, [signedOut]);

  async function open(plan: BillingPlan) {
    setOpening(true);
    setFailure(undefined);
    try {
      const { order, purchase } = await openPurchase(
        { arenaId: arena.id, plan, paidUntil: arena.paidUntil },
        (order) => fetchPurchase(order, arena.id),
      );
      await setPurchase(purchaseKey(purchase.id), purchase, { revalidate: false });
      setOrder(order);
    } catch (error) {
      setFailure(error);
    } finally {
      setOpening(false);
    }
  }

  return {
    /** A compra na tela. Nula enquanto a pessoa escolhe o plano. */
    order: active,
    purchase,
    /** Fim do novo período, quando o servidor confirma o pagamento. */
    paidUntil: active && purchase && isPaid(active, purchase) ? purchase.paidUntil : null,
    /** Falha ao acompanhar. A de criar é `failure`. */
    error,
    isChecking: isValidating,
    onCheck: () => mutate(),
    open,
    isOpening,
    failure,
    onChangePlan: () => {
      leaveOrder(arena.id);
      setOrder(null);
      setFailure(undefined);
    },
  };
}
