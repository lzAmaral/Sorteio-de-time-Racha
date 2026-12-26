import type * as React from "react"
import { CheckIcon, ClockIcon, TriangleAlertIcon } from "lucide-react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center gap-2 font-semibold whitespace-nowrap",
  {
    variants: {
      variant: {
        /** Livre, confirmado, pago. */
        success: "bg-success-bg text-success",
        /** Esperando alguém fazer algo, com prazo. */
        pending: "bg-pending-bg text-pending",
        /** Venceu, foi recusado, deu errado. */
        destructive: "bg-destructive-bg text-destructive",
        /** Informação que não é situação: "horário fixo". */
        neutral: "bg-muted text-foreground",
      },
      size: {
        /** No alto da tela: é a primeira coisa a ler. */
        default: "rounded-sm px-3 py-2",
        /** Dentro de uma linha. */
        sm: "gap-1.5 rounded-sm px-2 py-1",
      },
    },
    defaultVariants: { variant: "neutral", size: "default" },
  }
)

const ICONS = {
  success: CheckIcon,
  pending: ClockIcon,
  destructive: TriangleAlertIcon,
}

/** Situação, sempre com palavra e ícone. O ícone já vem com a variante. */
function Badge({
  className,
  variant = "neutral",
  size,
  children,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  const Icon = variant && variant !== "neutral" ? ICONS[variant] : null
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant, size }), className)} {...props}>
      {Icon && <Icon aria-hidden="true" className="size-5 shrink-0" />}
      {children}
    </span>
  )
}

export { Badge }
