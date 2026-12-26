import { cn } from "@/lib/utils";
import { SITE_NAME } from "@/lib/site";

/** A abertura do sorteio e da oferta: o piso azul, a marca e a frase em letra de camisa. */
export function Hero({
  title,
  action,
  className,
  children,
}: {
  title: string;
  /** À direita da marca, com `buttonVariants({ variant: "court" })`. */
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <header className={cn("bg-primary px-4 pb-6 text-primary-foreground lg:pb-12", className)}>
      <div className="mx-auto max-w-5xl">
        <div className="flex min-h-14 items-center justify-between">
          <p className="font-semibold">{SITE_NAME}</p>
          {action}
        </div>
        <h1 className="type-hero mt-2 lg:mt-8">{title}</h1>
        <p className="mt-4 text-pretty lg:max-w-xl">{children}</p>
      </div>
    </header>
  );
}
