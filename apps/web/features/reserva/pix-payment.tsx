import type { BookingByLink } from "@racha/contracts";
import { formatCents } from "@racha/core";
import { useState } from "react";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";

/**
 * O valor e o Pix da quadra. Copiar vem antes do QR: quem está no celular não tem como apontar
 * a câmera para a própria tela.
 */
export function PixPayment({
  pix,
  priceCents,
  isWaiting,
}: Pick<BookingByLink, "pix" | "priceCents"> & {
  /** A quadra ainda não confirmou: pagar não é o próximo passo, e o código fica guardado. */
  isWaiting: boolean;
}) {
  const [isOpen, setOpen] = useState(false);
  const shown = isOpen || !isWaiting ? pix : null;
  return (
    <>
      <section className="grid gap-3 rounded-lg bg-muted p-4">
        <h2 className="type-title">
          {isWaiting ? "Pague depois da confirmação" : "Pague para a quadra"}
        </h2>
        {isWaiting && pix && (
          <p className="text-muted-foreground">
            Assim, se ela recusar, você não precisa pedir o dinheiro de volta. Pague antes só se ela
            pedir.
          </p>
        )}
        <dl className="grid gap-3">
          <div>
            <dt className="text-muted-foreground">Valor</dt>
            <dd className="type-display">{formatCents(priceCents)}</dd>
          </div>
          {shown && (
            <div>
              <dt className="text-muted-foreground">Quem recebe</dt>
              <dd className="font-semibold break-words">{shown.receiverName}</dd>
            </div>
          )}
        </dl>
        {!pix && (
          <p className="text-muted-foreground">Combine o pagamento direto com a quadra.</p>
        )}
        {pix && !shown && (
          <Button variant="outline" size="lg" onClick={() => setOpen(true)}>
            Ver o Pix da quadra
          </Button>
        )}
        {shown && (
          <>
            {isWaiting && (
              <CopyButton variant="outline" size="lg" text={shown.code}>
                Copiar código Pix
              </CopyButton>
            )}
            <PixQr code={shown.code} />
            <p className="text-muted-foreground">
              O código já leva o valor, e o dinheiro vai direto para a quadra. Confira o nome de quem
              recebe antes de confirmar no banco.
            </p>
          </>
        )}
      </section>
      {shown && !isWaiting && (
        <ActionBar className="order-last">
          <CopyButton size="lg" className="flex-1" text={shown.code}>
            Copiar código Pix
          </CopyButton>
        </ActionBar>
      )}
    </>
  );
}

/** Para pagar por outro celular. A biblioteca só é baixada quando alguém pede. */
function PixQr({ code }: { code: string }) {
  const [state, setState] = useState<"idle" | "loading" | "failed" | { size: number; path: string }>(
    "idle",
  );

  async function show() {
    setState("loading");
    try {
      const { encode } = await import("uqr");
      const { data, size } = encode(code, { border: 2 });
      const path = data
        .flatMap((row, y) => row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : "")))
        .join("");
      setState({ size, path });
    } catch {
      setState("failed");
    }
  }

  if (typeof state === "object") {
    return (
      <svg
        role="img"
        aria-label="QR code do Pix da quadra"
        viewBox={`0 0 ${state.size} ${state.size}`}
        shapeRendering="crispEdges"
        className="mx-auto w-full max-w-72 rounded-sm bg-background text-foreground"
      >
        <path d={state.path} fill="currentColor" />
      </svg>
    );
  }
  return (
    <>
      <Button variant="outline" size="lg" loading={state === "loading"} onClick={show}>
        {state === "loading" ? "Gerando…" : "Mostrar QR code"}
      </Button>
      {state === "failed" && (
        <Alert variant="destructive" title="Sem internet para gerar o QR code">
          Tente de novo ou use o código.
        </Alert>
      )}
    </>
  );
}
