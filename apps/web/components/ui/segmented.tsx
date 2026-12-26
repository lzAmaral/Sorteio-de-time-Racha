"use client"

import * as React from "react"
import { cn } from "cn"
import { useCheckedInView } from "@/components/ui/use-checked-in-view"

/**
 * Troca o que a tela mostra, entre poucas opções: a quadra, no topo azul. Divide a largura por
 * igual; com nomes longos, desliza com o dedo. É `radio` nativo.
 */
function Segmented<Value extends string>({
  legend,
  options,
  value,
  onChange,
  className,
}: {
  /** Lido pelo leitor de tela; não aparece. */
  legend: string
  options: readonly { value: Value; label: string }[]
  value: Value
  onChange: (value: Value) => void
  className?: string
}) {
  const name = React.useId()
  const strip = useCheckedInView<HTMLDivElement>(value)
  return (
    <fieldset data-slot="segmented" className={cn("min-w-0", className)}>
      <legend className="sr-only">{legend}</legend>
      <div
        ref={strip}
        className="flex overflow-x-auto overscroll-x-contain rounded-lg border border-primary-foreground p-1 [scrollbar-width:none]"
      >
        {options.map((option) => (
          <label
            key={option.value}
            className="relative flex h-11 min-w-max flex-1 shrink-0 cursor-pointer items-center justify-center rounded-sm px-4 whitespace-nowrap transition-colors select-none hover:bg-primary-hover has-checked:bg-background has-checked:font-semibold has-checked:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-primary-foreground has-focus-visible:ring-inset has-checked:has-focus-visible:ring-ring"
          >
            <input
              type="radio"
              name={name}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className="absolute inset-0 size-full cursor-[inherit] appearance-none outline-none"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export { Segmented }
