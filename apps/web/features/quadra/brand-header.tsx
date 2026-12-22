import { Shirt } from "lucide-react";

/** Topo do painel, com a marca. `children` fica à direita. */
export function BrandHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="flex min-h-16 items-center gap-2.5">
      <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <Shirt aria-hidden="true" className="size-4" />
      </div>
      <p className="flex-1 font-semibold tracking-tight">VaiTerRacha</p>
      {children}
    </header>
  );
}
