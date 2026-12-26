import * as React from "react"
import { ClockIcon, InfoIcon, TriangleAlertIcon } from "lucide-react"
import { cn } from "cn"

const STYLES = {
  default: { Icon: InfoIcon, box: "bg-muted", accent: "" },
  pending: { Icon: ClockIcon, box: "bg-pending-bg", accent: "text-pending" },
  destructive: { Icon: TriangleAlertIcon, box: "bg-destructive-bg", accent: "text-destructive" },
}

/**
 * Aviso no meio da tela, que fica até a situação mudar. `destructive` é falha e diz o que
 * fazer; `pending` tem prazo; o padrão é informação. Erro de um campo é `FieldError`; o que
 * dá para desfazer, `toast`.
 */
function Alert({
  className,
  variant = "default",
  title,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "title"> & {
  variant?: keyof typeof STYLES
  /** O que aconteceu, em poucas palavras. O texto diz o que fazer. */
  title?: React.ReactNode
}) {
  const { Icon, box, accent } = STYLES[variant]
  return (
    <div
      role={variant === "destructive" ? "alert" : "status"}
      data-slot="alert"
      className={cn("flex w-full gap-3 rounded-lg p-4", box, className)}
      {...props}
    >
      <Icon aria-hidden="true" className={cn("mt-0.5 size-5 shrink-0", accent)} />
      <div className="min-w-0 flex-1">
        {title && <p className={cn("font-semibold", accent)}>{title}</p>}
        {children}
      </div>
    </div>
  )
}

export { Alert }
