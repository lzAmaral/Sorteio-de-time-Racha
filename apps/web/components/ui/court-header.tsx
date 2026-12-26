import type * as React from "react"
import { cn } from "cn"

/**
 * O topo azul, de borda a borda: o piso da quadra. Leva o nome da tela em letra grande.
 * `action` fica à direita do título, com `Button variant="court"`; o resto vai embaixo.
 */
function CourtHeader({
  title,
  as: Title = "h1",
  action,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"header">, "title"> & {
  title: React.ReactNode
  /** Dentro de outra página, que já tem o título dela. */
  as?: "h1" | "h2" | "h3" | "p"
  action?: React.ReactNode
}) {
  return (
    <header
      data-slot="court-header"
      className={cn(
        "-mx-4 bg-primary px-4 pt-6 pb-4 text-primary-foreground",
        className
      )}
      {...props}
    >
      <div className="flex items-start gap-2">
        <Title className="type-display min-w-0 flex-1 break-words">{title}</Title>
        {action && <div className="-my-1 -mr-3 flex shrink-0">{action}</div>}
      </div>
      {children}
    </header>
  )
}

export { CourtHeader }
