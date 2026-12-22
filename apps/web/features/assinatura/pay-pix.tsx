import type { Arena, BillingPlan, Purchase } from "@racha/contracts";
import { formatCents } from "@racha/core";
import { ArrowLeft, Clock, QrCode as QrCodeIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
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
}: {
  arena: Arena;
  plan: BillingPlan;
  /** Ausente enquanto carrega, ao voltar para uma compra que já existia. */
  purchase: Purchase | undefined;
  error: unknown;
  isChecking: boolean;
  onCheck: () => Promise<unknown>;
  onChangePlan: () => void;
}) {
  const isOnline = useOnline();
  const pixCode = purchase?.pixCode;

  return (
    <>
      <header className="flex h-16 items-center">
        <Button variant="ghost" size="icon" className="-ml-3" aria-label="Voltar aos planos" onClick={onChangePlan}>
          <ArrowLeft />
        </Button>
      </header>
      <main className="flex-1 pb-8">
        <Badge variant="pending" className={purchase ? "" : "invisible"}>
          <Clock /> Esperando o pagamento
        </Badge>
        <h1 className="mt-3 text-muted-foreground">Mensalidade por {planName(plan)}</h1>
        <p className="text-5xl leading-14 font-semibold tracking-tight tabular-nums">
          {formatCents(PLANS[plan].amountCents)}
        </p>
        <p className="mt-1 h-6 text-muted-foreground tabular-nums">
          {purchase?.expiresAt && `Pague até ${formatDeadline(purchase.expiresAt, Date.now())}`}
        </p>

        <div className="mt-6 grid gap-3">
          {pixCode ? (
            <>
              <CopyButton size="lg" text={pixCode}>
                Copiar código Pix
              </CopyButton>
              <QrToggle pixCode={pixCode} />
            </>
          ) : error !== undefined ? (
            <>
              <Alert variant="destructive">{messageOf(error)}</Alert>
              <Button size="lg" loading={isChecking} onClick={onCheck}>
                {isChecking ? "Tentando…" : "Tentar de novo"}
              </Button>
            </>
          ) : (
            <Button size="lg" loading>
              Buscando o seu Pix…
            </Button>
          )}
        </div>

        {pixCode && (!isOnline || isApiError(error, "offline", "timeout")) && (
          <Alert className="mt-4">
            Sem internet. Quando ela voltar, conferimos o pagamento sozinhos.
          </Alert>
        )}

        <ol className="mt-6 grid list-decimal gap-2 pl-5 marker:text-muted-foreground">
          <li>Copie o código e abra o aplicativo do seu banco.</li>
          <li>Escolha Pix copia e cola e confira o valor.</li>
          <li>Pague e volte aqui: esta tela muda sozinha.</li>
        </ol>
        <p className="mt-4 text-sm text-muted-foreground">
          Quem processa o Pix é a AbacatePay. No banco, o nome de quem recebe pode não ser
          VaiTerRacha.
        </p>

        <AlreadyPaid arena={arena} plan={plan} onCheck={onCheck} />
      </main>
    </>
  );
}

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
        <QrCodeIcon /> {state === "open" ? "Esconder QR Code" : "Mostrar QR Code"}
      </Button>
      {state === "open" && QrCode && <QrCode text={pixCode} />}
      {state === "failed" && (
        <Alert variant="destructive">
          Não deu para carregar o QR Code. Confira a internet e tente de novo, ou use o código.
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
