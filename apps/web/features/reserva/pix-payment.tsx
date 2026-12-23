import type { BookingByLink } from "@racha/contracts";
import { formatCents } from "@racha/core";
import { QrCode } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";

/**
 * O Pix da quadra. Copiar vem antes do QR: quem está no celular não tem como apontar a
 * câmera para a própria tela.
 */
export function PixPayment({
  pix,
  priceCents,
  isMain,
}: {
  pix: NonNullable<BookingByLink["pix"]>;
  priceCents: number;
  /** Se pagar é o próximo passo da tela. */
  isMain: boolean;
}) {
  return (
    <div className="grid gap-3">
      <dl className="grid gap-1 rounded-lg bg-muted px-3 py-3 leading-snug">
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Valor</dt>
          <dd className="font-semibold tabular-nums">{formatCents(priceCents)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="shrink-0 text-muted-foreground">Quem recebe</dt>
          <dd className="min-w-0 text-right font-semibold break-words">{pix.receiverName}</dd>
        </div>
      </dl>
      <CopyButton size="lg" variant={isMain ? "default" : "outline"} text={pix.code}>
        Copiar código Pix
      </CopyButton>
      <PixQr code={pix.code} />
      <p className="text-sm text-muted-foreground">
        O dinheiro vai direto para a quadra. Confira o nome de quem recebe antes de confirmar no
        app do banco.
      </p>
    </div>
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
        className="mx-auto w-full max-w-72 text-foreground"
      >
        <path d={state.path} fill="currentColor" />
      </svg>
    );
  }
  return (
    <>
      <Button variant="ghost" size="lg" loading={state === "loading"} onClick={show}>
        <QrCode /> {state === "loading" ? "Gerando…" : "Mostrar QR code"}
      </Button>
      {state === "failed" && (
        <Alert variant="destructive">
          Sem internet para gerar o QR code. Tente de novo ou use o código.
        </Alert>
      )}
    </>
  );
}
