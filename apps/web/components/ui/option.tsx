import * as React from "react"
import { cn } from "cn"

/**
 * Escolha em opções visíveis: dia, quadra, horário, duração, plano. É `radio` nativo (ou
 * `checkbox`, com `multiple`), então teclado, leitor de tela e formulário funcionam sem
 * JavaScript.
 */
function OptionGroup({
  legend,
  hideLegend = false,
  scroll = false,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"fieldset">, "legend"> & {
  legend: string
  /** Esconde o título da tela, mas não do leitor de tela. */
  hideLegend?: boolean
  /** Uma linha só, que desliza com o dedo. Sem ele, quebra em várias linhas. */
  scroll?: boolean
}) {
  return (
    <fieldset
      data-slot="option-group"
      className={cn("min-w-0", className)}
      {...props}
    >
      <legend
        className={cn("mb-2 text-base font-semibold", hideLegend && "sr-only")}
      >
        {legend}
      </legend>
      <div
        className={cn(
          "flex gap-2",
          // A margem negativa leva a fileira até a borda da tela; o respiro de 4 px
          // não deixa o anel de foco ser cortado.
          scroll
            ? "-mx-4 snap-x scroll-px-4 overflow-x-auto overscroll-x-contain px-4 py-1 [scrollbar-width:none]"
            : "flex-wrap"
        )}
      >
        {children}
      </div>
    </fieldset>
  )
}

/**
 * `description` é a segunda linha: o preço do horário, o dia do mês. `multiple` deixa marcar
 * mais de uma, como os dias da semana em que a quadra abre.
 */
function Option({
  className,
  children,
  description,
  multiple = false,
  ...props
}: Omit<React.ComponentProps<"input">, "type"> & {
  description?: React.ReactNode
}) {
  return (
    <label
      data-slot="option"
      className={cn(
        "group/option relative flex min-h-11 min-w-11 shrink-0 cursor-pointer snap-start flex-col items-center justify-center rounded-lg border border-border bg-background px-3.5 py-1.5 text-center text-base leading-5 font-medium tabular-nums transition-colors select-none hover:border-input has-checked:border-selected has-checked:bg-selected has-checked:text-selected-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-disabled:cursor-not-allowed has-disabled:border-dashed has-disabled:bg-muted has-disabled:text-placeholder",
        className
      )}
    >
      <input
        type={multiple ? "checkbox" : "radio"}
        className="absolute inset-0 size-full cursor-[inherit] appearance-none outline-none"
        {...props}
      />
      <span className="group-has-disabled/option:line-through">{children}</span>
      {description != null && (
        <span className="text-sm leading-5 font-normal opacity-80">
          {description}
        </span>
      )}
    </label>
  )
}

export { OptionGroup, Option }
