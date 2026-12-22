import * as React from "react"
import { CircleAlertIcon, InfoIcon } from "lucide-react"
import { cn } from "cn"

/**
 * Aviso no meio da tela, que fica até a situação mudar. `destructive` é falha e diz o que
 * fazer; o padrão é informação. Erro de um campo é `FieldError`; o que dá para desfazer, `toast`.
 */
function Alert({
  className,
  variant = "default",
  children,
  ...props
}: React.ComponentProps<"div"> & { variant?: "default" | "destructive" }) {
  const Icon = variant === "destructive" ? CircleAlertIcon : InfoIcon
  return (
    <div
      role={variant === "destructive" ? "alert" : "status"}
      data-slot="alert"
      className={cn(
        "flex w-full gap-2.5 rounded-lg px-3 py-2.5 text-base leading-snug",
        variant === "destructive"
          ? "bg-destructive-bg text-destructive"
          : "bg-muted text-foreground",
        className
      )}
      {...props}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4.5 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

export { Alert }
