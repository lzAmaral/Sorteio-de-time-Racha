import { useEffect, useState } from "react";
import type { ComponentType } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/**
 * Folha em um arquivo separado: ela, o formulário e a validação pesam mais do que a tela de
 * baixo. O arquivo é buscado quando a tela sossega, ou na hora em que a pessoa toca em algo.
 */
export function LazySheet<Props extends object>({
  load,
  isOpen,
  onClose,
  props,
}: {
  /** Fora do componente, para não mudar a cada desenho. */
  load: () => Promise<ComponentType<Props>>;
  isOpen: boolean;
  onClose: () => void;
  props: Props;
}) {
  const [Loaded, setLoaded] = useState<ComponentType<Props>>();
  const [isLate, setLate] = useState(false);

  function start() {
    setLate(false);
    load().then(
      (component) => setLoaded(() => component),
      () => setLate(true),
    );
  }

  useEffect(() => {
    if (Loaded) return;
    if (isOpen) return start();
    const timer = setTimeout(start, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `start` só lê `load`, que é fixo.
  }, [isOpen, Loaded]);

  if (Loaded) return <Loaded {...props} />;
  return isOpen && <Opening isLate={isLate} onRetry={start} onClose={onClose} />;
}

/** Responde ao toque enquanto o arquivo chega. */
function Opening({
  isLate,
  onRetry,
  onClose,
}: {
  isLate: boolean;
  onRetry: () => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-foreground/60" onClick={onClose}>
      <div
        role="status"
        className="mx-auto grid min-h-40 w-full max-w-md content-center gap-3 rounded-t-xl bg-background p-4"
        onClick={(event) => event.stopPropagation()}
      >
        {isLate ? (
          <>
            <Alert variant="destructive" title="Sem internet para abrir">
              Confira a conexão.
            </Alert>
            <Button size="lg" variant="outline" onClick={onRetry}>
              Tentar de novo
            </Button>
          </>
        ) : (
          <p className="text-center text-muted-foreground">Abrindo…</p>
        )}
      </div>
    </div>
  );
}
