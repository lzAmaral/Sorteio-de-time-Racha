import { XIcon } from "lucide-react";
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
    <Drawer open={isOpen} disablePointerDismissal={isForm} onOpenChange={(open) => !open && onClose()}>
      <DrawerKeyboardProvider>
        <DrawerContent className="mx-auto max-w-md data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-2.5rem)]">
          {children}
        </DrawerContent>
      </DrawerKeyboardProvider>
    </Drawer>
  );
}

/** Título e botão de fechar. Fica parado enquanto o resto rola. */
export function SheetHeader({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex shrink-0 items-start gap-2 pt-2 pr-1.5 pl-4">
      <DrawerTitle className="min-w-0 flex-1 py-2.5 text-xl leading-tight tracking-tight wrap-anywhere">
        {children}
      </DrawerTitle>
      <DrawerClose render={<Button size="icon" variant="ghost" aria-label="Fechar" />}>
        <XIcon className="size-5" />
      </DrawerClose>
    </div>
  );
}

export const SheetBody = ({ children }: { children: React.ReactNode }) => (
  <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-1 pb-4">{children}</div>
);

/** Ação principal, ao alcance do polegar. Sobe com o teclado. */
export const SheetFooter = ({ children }: { children: React.ReactNode }) => (
  <div className="grid shrink-0 gap-2 border-t bg-popover px-4 pt-3 pb-[calc(max(0.75rem,env(safe-area-inset-bottom))+var(--drawer-keyboard-inset,0px))]">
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
