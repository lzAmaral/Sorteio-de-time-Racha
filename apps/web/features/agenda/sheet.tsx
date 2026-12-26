import { cn } from "cn";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerKeyboardProvider,
  DrawerTitle,
} from "@/components/ui/drawer";

/**
 * A folha da agenda. Existe uma só, e o que muda é o que está dentro: assim o botão de voltar
 * do celular sempre fecha a folha, em vez de sair do painel.
 */
export function Sheet({
  isOpen,
  isForm = false,
  onClose,
  children,
}: {
  isOpen: boolean;
  /** Tocar fora não fecha: quem só quer esconder o teclado perderia o que digitou. */
  isForm?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useBackToClose(isOpen, onClose);
  return (
    <Drawer
      open={isOpen}
      showSwipeHandle
      disablePointerDismissal={isForm}
      onOpenChange={(open) => !open && onClose()}
    >
      <DrawerKeyboardProvider>
        <DrawerContent className="mx-auto max-w-md data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-2.5rem)]">
          {children}
        </DrawerContent>
      </DrawerKeyboardProvider>
    </Drawer>
  );
}

/** Título e "Fechar". Fica parado enquanto o resto rola. */
export function SheetHeader({
  status,
  children,
}: {
  /** Situação, acima do título: é a primeira coisa a ler. */
  status?: React.ReactNode;
  children: React.ReactNode;
}) {
  const title = (className: string) => (
    <DrawerTitle className={cn("min-w-0 wrap-anywhere", className)}>{children}</DrawerTitle>
  );
  return (
    <div className={cn("shrink-0 px-4 pt-3", !status && "pb-3")}>
      <div className="flex items-start justify-between gap-4">
        {status ?? title("flex-1 pt-1")}
        <DrawerClose render={<Button variant="link" className="my-0" />}>Fechar</DrawerClose>
      </div>
      {status && title("mt-2")}
    </div>
  );
}

export const SheetBody = ({ children }: { children: React.ReactNode }) => (
  <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-1 pb-4">{children}</div>
);

/** Ação principal, ao alcance do polegar. Sobe com o teclado. */
export const SheetFooter = ({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) => (
  <div
    className={cn(
      "grid shrink-0 grid-cols-1 gap-2 bg-popover px-4 pt-3 pb-[calc(max(1rem,env(safe-area-inset-bottom))+var(--drawer-keyboard-inset,0px))]",
      className,
    )}
  >
    {children}
  </div>
);

/** Uma entrada no histórico enquanto a folha está aberta, sem mudar o endereço. */
function useBackToClose(isOpen: boolean, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!isOpen) return;
    const isOurs = () => (window.history.state as { sheet?: boolean } | null)?.sheet === true;
    window.history.pushState({ sheet: true }, "");
    const onBack = () => {
      if (!isOurs()) close.current();
    };
    window.addEventListener("popstate", onBack);
    return () => {
      window.removeEventListener("popstate", onBack);
      // Se um link já levou a outra tela, não há o que desfazer.
      if (isOurs()) window.history.back();
    };
  }, [isOpen]);
}
