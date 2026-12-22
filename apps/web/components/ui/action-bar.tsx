import * as React from "react"
import { cn } from "cn"

/**
 * Resumo e ação principal fixos embaixo, ao alcance do polegar. Fica no fim do conteúdo
 * (`sticky`), então nunca cobre o último campo nem briga com o teclado do celular.
 */
function ActionBar({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="action-bar"
      className={cn(
        "sticky bottom-0 z-20 -mx-4 flex items-center gap-3 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]",
        className
      )}
      {...props}
    />
  )
}

export { ActionBar }
