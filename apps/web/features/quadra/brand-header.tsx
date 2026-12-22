import { Shirt } from "lucide-react";

/** Topo do painel, com a marca ou o nome da quadra. `children` fica à direita. */
export function BrandHeader({
  title,
  children,
}: {
  /** Nome da tela, no lugar da marca. */
  title?: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="flex min-h-16 items-center gap-2.5">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <Shirt aria-hidden="true" className="size-4" />
      </div>
      {title ? (
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold tracking-tight">{title}</h1>
      ) : (
        <p className="flex-1 font-semibold tracking-tight">VaiTerRacha</p>
      )}
      {children}
    </header>
  );
}
