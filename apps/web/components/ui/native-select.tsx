import * as React from "react"
import { ChevronDownIcon } from "lucide-react"
import { cn } from "cn"

/**
 * Lista do próprio celular, para muitas opções em ordem, como as horas do dia. Para poucas
 * opções, use `option`: ela mostra tudo sem precisar abrir.
 */
function NativeSelect({
  className,
  ...props
}: React.ComponentProps<"select">) {
  return (
    <div data-slot="native-select-wrapper" className="relative w-full min-w-0">
      <select
        data-slot="native-select"
        className={cn(
          "h-11 w-full min-w-0 appearance-none truncate rounded-lg border border-input bg-background pr-9 pl-3 text-base tabular-nums transition-colors outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:bg-muted disabled:text-placeholder aria-invalid:border-destructive aria-invalid:ring-1 aria-invalid:ring-destructive",
          className
        )}
        {...props}
      />
      <ChevronDownIcon
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  )
}

export { NativeSelect }
