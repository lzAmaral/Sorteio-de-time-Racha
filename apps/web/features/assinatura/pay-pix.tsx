import type { Arena, BillingPlan, Purchase } from "@racha/contracts";
import { formatCents } from "@racha/core";
import { Clock } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { BackBar } from "@/features/quadra/back-bar";
import { isApiError, messageOf } from "@/lib/api";
import { AlreadyPaid } from "./already-paid";
import { formatDeadline } from "./format";
import { planName, PLANS } from "./plans";

/** O Pix esperando pagamento. Muda sozinha quando o servidor confirma. */
export function PayPix({
  arena,
  plan,
  purchase,
  error,
  isChecking,
  onCheck,
  onChangePlan,
  backTo,
}: {
  arena: Arena;
  plan: BillingPlan;
  /** Ausente enquanto carrega, ao voltar para uma compra que já existia. */
  purchase: Purchase | undefined;
  error: unknown;
  isChecking: boolean;
  onCheck: () => Promise<unknown>;
  onChangePlan: () => void;
  backTo: string;
}) {
  const isOnline = useOnline();
  const pixCode = purchase?.pixCode;

  return (
    <>
      <BackBar href={backTo}>{arena.name}</BackBar>
      <main className="grid flex-1 content-start gap-6 pt-6 pb-8">
        {purchase ? (
          <Deadline expiresAt={purchase.expiresAt} />
        ) : (
          <div className="grid gap-3">
            <h1 className="type-display">Pague com Pix</h1>
            {error !== undefined && (
              <Alert variant="destructive" title="Não deu para buscar o seu Pix">
                {messageOf(error)}
              </Alert>
            )}
          </div>
        )}

        <section aria-label="Valor" className="grid gap-3 rounded-lg bg-muted p-4">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-muted-foreground">{planName(plan)} de página</p>
            <p className="type-display whitespace-nowrap">{formatCents(PLANS[plan].amountCents)}</p>
          </div>
          {pixCode && <QrToggle pixCode={pixCode} />}
        </section>

        {pixCode && (!isOnline || isApiError(error, "offline", "timeout")) && (
          <Alert title="Sem internet">
            Quando ela voltar, conferimos o pagamento sozinhos.
          </Alert>
        )}

        {(pixCode || error === undefined) && (
          <>
            <p>
              No aplicativo do banco, escolha Pix copia e cola. Depois volte aqui: esta tela muda
              sozinha quando o pagamento cair.
            </p>
            <p className="text-muted-foreground">
              Confira o valor antes de pagar. Quem processa o Pix é a AbacatePay, e o nome de quem
              recebe pode não ser VaiTerRacha.
            </p>
          </>
        )}

        <div className="grid justify-items-start gap-4">
          <AlreadyPaid arena={arena} plan={plan} onCheck={onCheck} />
          <Button variant="link" onClick={onChangePlan}>
            Trocar de plano
          </Button>
        </div>
      </main>
      <ActionBar>
        {pixCode ? (
          <CopyButton size="lg" className="w-full" text={pixCode}>
            Copiar código Pix
          </CopyButton>
        ) : error !== undefined ? (
          <Button size="lg" className="w-full" loading={isChecking} onClick={onCheck}>
            {isChecking ? "Tentando…" : "Tentar de novo"}
          </Button>
        ) : (
          <Button size="lg" className="w-full" loading>
            Buscando o seu Pix…
          </Button>
        )}
      </ActionBar>
    </>
  );
}

/** Até quando pagar: o que mais importa nesta tela. */
const Deadline = ({ expiresAt }: { expiresAt: number | null }) => (
  <div className="rounded-lg border border-dashed border-pending bg-pending-bg p-4 text-pending">
    <p role="status" className="flex items-center gap-2 font-semibold">
      <Clock aria-hidden="true" className="size-5 shrink-0" /> Esperando o pagamento
    </p>
    <h1 className="mt-1 type-display">
      {expiresAt === null ? "Pague com Pix" : `Pague até ${formatDeadline(expiresAt, Date.now())}`}
    </h1>
  </div>
);

/** Para quem abriu aqui e vai pagar com outro aparelho. */
function QrToggle({ pixCode }: { pixCode: string }) {
  const [state, setState] = useState<"closed" | "loading" | "failed" | "open">("closed");
  const [QrCode, setQrCode] = useState<typeof import("./qr-code").default>();

  async function open() {
    setState("loading");
    try {
      const { default: component } = await import("./qr-code");
      setQrCode(() => component);
      setState("open");
    } catch {
      setState("failed");
    }
  }

  return (
    <>
      <Button
        size="lg"
        variant="outline"
        aria-expanded={state === "open"}
        loading={state === "loading"}
        onClick={() => (state === "open" ? setState("closed") : open())}
      >
        {state === "open" ? "Esconder QR code" : "Mostrar QR code"}
      </Button>
      {state === "open" && QrCode && (
        <figure>
          <QrCode text={pixCode} />
          <figcaption className="mt-3 text-center text-balance text-muted-foreground">
            Leia com o aplicativo do banco no outro aparelho.
          </figcaption>
        </figure>
      )}
      {state === "failed" && (
        <Alert variant="destructive" title="Não deu para carregar o QR code">
          Confira a internet e tente de novo, ou use o código.
        </Alert>
      )}
    </>
  );
}

function useOnline(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener("online", onChange);
      window.addEventListener("offline", onChange);
      return () => {
        window.removeEventListener("online", onChange);
        window.removeEventListener("offline", onChange);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}
