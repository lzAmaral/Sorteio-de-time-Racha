import * as React from "react"
import { cn } from "cn"

/**
 * Resumo e ação principal presos embaixo, sobre cal, ao alcance do polegar. Fica no fim do conteúdo
 * (`sticky`), então nunca cobre o último campo nem briga com o teclado do celular.
 */
function ActionBar({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="action-bar"
      className={cn(
        "sticky bottom-0 z-20 -mx-4 mt-auto flex items-center gap-2 border-t bg-muted px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]",
        className
      )}
      {...props}
    />
  )
}

export { ActionBar }
