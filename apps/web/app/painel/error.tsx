"use client";

import { Button } from "@/components/ui/button";

/** Defeito nosso. Sem isto, o Next mostra uma tela em inglês e sem saída. */
export default function PanelError() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 pb-24 text-center">
      <h1 className="text-xl font-semibold">Algo deu errado nesta tela</h1>
      <p className="text-balance text-muted-foreground">
        O que você preencheu está guardado neste celular.
      </p>
      <Button size="lg" onClick={() => window.location.reload()}>
        Abrir de novo
      </Button>
    </main>
  );
}
