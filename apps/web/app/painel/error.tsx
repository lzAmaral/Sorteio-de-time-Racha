"use client";

import { Button } from "@/components/ui/button";
import { Problem } from "@/features/reserva/problem";

/** Defeito nosso. Sem isto, o Next mostra uma tela em inglês e sem saída. */
export default function PanelError() {
  return (
    <Problem title="Algo deu errado nesta tela">
      <p>O que você preencheu está guardado neste celular.</p>
      <Button size="lg" onClick={() => window.location.reload()}>
        Abrir de novo
      </Button>
    </Problem>
  );
}
