"use client";

import { useEffect, useState } from "react";
import type { ComponentType } from "react";
import { Button } from "@/components/ui/button";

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
    <div className="min-h-160 overflow-clip rounded-xl border bg-background">
      {Flow ? <Flow /> : isLate ? <Late onRetry={load} /> : <Skeleton />}
    </div>
  );
}

function Late({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="grid min-h-160 place-content-center justify-items-center gap-3 p-4 text-center">
      <p>Sem internet para abrir o exemplo.</p>
      <Button variant="outline" onClick={onRetry}>
        Tentar de novo
      </Button>
    </div>
  );
}

function Skeleton() {
  const block = "animate-pulse rounded-lg bg-muted";
  return (
    <div role="status" aria-label="Carregando o exemplo">
      <div className="h-13 bg-selected" />
      <div className="px-4 pt-5">
        <div className={`h-7 w-3/5 ${block}`} />
        <div className={`mt-2 h-5 w-4/5 ${block}`} />
        <div className={`mt-6 h-20 ${block}`} />
        <div className={`mt-6 h-18 ${block}`} />
        <div className={`mt-6 h-36 ${block}`} />
      </div>
    </div>
  );
}
