import type * as React from "react"
import { MinusIcon, PlusIcon } from "lucide-react"
import { cn } from "cn"

/**
 * Menos e mais, com o valor no meio. As bordas usam a cor do texto em volta, então serve no
 * branco e na tinta.
 */
function Stepper({
  value,
  lessLabel,
  moreLabel,
  onLess,
  onMore,
  className,
}: {
  value: React.ReactNode
  /** Para o leitor de tela: "Meia hora a menos". */
  lessLabel: string
  moreLabel: string
  /** Sem função, o botão fica desligado: chegou no limite. */
  onLess?: () => void
  onMore?: () => void
  className?: string
}) {
  const button =
    "grid h-full w-11 shrink-0 cursor-pointer place-items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-current focus-visible:ring-inset disabled:cursor-default disabled:opacity-40 [&_svg]:size-5"
  return (
    <div
      role="group"
      data-slot="stepper"
      className={cn("flex h-12 items-center rounded-lg border border-current", className)}
    >
      <button type="button" aria-label={lessLabel} disabled={!onLess} onClick={onLess} className={button}>
        <MinusIcon aria-hidden="true" />
      </button>
      <span aria-live="polite" className="min-w-11 text-center font-semibold">
        {value}
      </span>
      <button type="button" aria-label={moreLabel} disabled={!onMore} onClick={onMore} className={button}>
        <PlusIcon aria-hidden="true" />
      </button>
    </div>
  )
}

export { Stepper }
