"use client";

import { useEffect, useState } from "react";
import type { ComponentType } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/**
 * A página já tem uma barra presa embaixo, de 84 px mais a linha. A da demonstração para em cima
 * dela, e só depois que há um horário escolhido: antes disso, seriam duas barras na tela sem nada
 * para fazer na de cima. O aviso da agenda também rola até acima da barra.
 */
const ABOVE_PAGE_BAR = [
  "[&_[data-slot=action-bar]]:bottom-[calc(4.25rem+max(1rem,env(safe-area-inset-bottom)))]",
  "[&_[data-slot=action-bar]]:pb-3",
  "[&_[data-slot=action-bar]:has(button:disabled)]:static",
  "[&_.scroll-mb-4]:scroll-mb-28",
].join(" ");

/**
 * Lugar da demonstração na página. O arquivo dela é buscado depois que o resto já apareceu: o
 * texto, o preço e o botão não esperam por ele no 4G. Ela também depende do relógio de quem
 * abre, então não pode sair pronta do build.
 */
export function Demo() {
  const [Flow, setFlow] = useState<ComponentType>();
  const [isLate, setLate] = useState(false);

  function load() {
    setLate(false);
    import("./demo-flow").then(
      ({ default: Loaded }) => setFlow(() => Loaded),
      () => setLate(true),
    );
  }
  useEffect(load, []);

  return (
    // `clip`, e não `hidden`: com `hidden`, a barra de baixo não gruda na tela.
    <div className={`min-h-160 overflow-clip rounded-lg border bg-background ${ABOVE_PAGE_BAR}`}>
      {Flow ? <Flow /> : isLate ? <Late onRetry={load} /> : <Skeleton />}
    </div>
  );
}

function Late({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="grid gap-3 p-4">
      <Alert variant="destructive" title="Não deu para abrir o exemplo">
        Confira a internet e tente de novo.
      </Alert>
      <Button variant="outline" size="lg" onClick={onRetry}>
        Tentar de novo
      </Button>
    </div>
  );
}

/** Mesmos lugares da demonstração pronta: a faixa, o topo azul, os dias e os horários. */
function Skeleton() {
  return (
    <div role="status" aria-label="Carregando o exemplo">
      <div className="h-13 bg-selected" />
      <div className="h-32 bg-primary" />
      <div className="h-14 border-b" />
      <div className="grid gap-1 px-4 pt-14">
        {[100, 100, 80, 55, 30].map((opacity, i) => (
          <div key={i} className="h-14 rounded-lg bg-muted" style={{ opacity: `${opacity}%` }} />
        ))}
      </div>
    </div>
  );
}
