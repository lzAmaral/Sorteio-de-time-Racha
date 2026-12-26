import type * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const slotRowVariants = cva(
  "flex min-h-14 w-full min-w-0 items-center gap-2 rounded-lg border px-4 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
  {
    variants: {
      variant: {
        free: "border-success bg-success-bg",
        busy: "border-muted-foreground bg-busy text-muted-foreground",
        pending: "border-dashed border-pending bg-pending-bg text-pending",
        /** Reserva, na agenda do dono. */
        booked: "bg-background",
      },
    },
  }
)

/**
 * Uma linha do dia: a hora à esquerda, a situação no meio e o valor à direita. A mesma peça na
 * página da quadra e na agenda do dono, para os dois lerem o dia do mesmo jeito. Com
 * `onClick`, é botão.
 */
function SlotRow({
  variant,
  time,
  label,
  aside,
  className,
  ...props
}: Omit<React.ComponentProps<"button">, "children"> &
  Required<Pick<VariantProps<typeof slotRowVariants>, "variant">> & {
    /** "19h", "20h30" ou "18h às 22h". Sem ela, a linha é um atalho: "Ver Society 2". */
    time?: string
    label: React.ReactNode
    /** Valor ou situação, à direita. Não encolhe: quem corta com "…" é `label`. */
    aside?: React.ReactNode
  }) {
  const isBusy = variant === "busy"
  const content = (
    <>
      {time && (
        <span className={cn("type-title min-w-16 shrink-0", isBusy && "-ml-2 rounded-sm bg-muted px-2")}>
          {time}
        </span>
      )}
      <span
        className={cn(
          "min-w-0 truncate font-semibold",
          variant === "free" && "text-success",
          isBusy ? "rounded-sm bg-muted px-2 font-normal" : "flex-1"
        )}
      >
        {label}
      </span>
      {aside != null && <span className="shrink-0">{aside}</span>}
    </>
  )
  const classes = cn(slotRowVariants({ variant }), className)
  if (!props.onClick) return <div className={classes}>{content}</div>
  return (
    <button
      type="button"
      data-slot="slot-row"
      {...props}
      className={cn(classes, "cursor-pointer transition-[filter] hover:brightness-97 active:brightness-94")}
    >
      {content}
    </button>
  )
}

export { SlotRow }
