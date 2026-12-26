"use client"

import * as React from "react"
import { cn } from "cn"
import { useCheckedInView } from "@/components/ui/use-checked-in-view"

/**
 * Fileira de borda a borda que desliza com o dedo, com um traço embaixo do escolhido: os dias.
 * É `radio` nativo.
 */
function TabStrip<Value extends string>({
  legend,
  options,
  value,
  onChange,
  className,
}: {
  /** Lido pelo leitor de tela; não aparece. */
  legend: string
  options: readonly { value: Value; label: React.ReactNode }[]
  value: Value
  onChange: (value: Value) => void
  className?: string
}) {
  const name = React.useId()
  const strip = useCheckedInView<HTMLDivElement>(value)
  return (
    <fieldset data-slot="tab-strip" className={cn("-mx-4 min-w-0 border-b", className)}>
      <legend className="sr-only">{legend}</legend>
      <div
        ref={strip}
        className="flex snap-x scroll-px-1 overflow-x-auto overscroll-x-contain px-1 [scrollbar-width:none]"
      >
        {options.map((option) => (
          <label
            key={option.value}
            className="relative flex h-14 shrink-0 cursor-pointer snap-start items-center px-3 whitespace-nowrap text-muted-foreground transition-colors select-none after:absolute after:inset-x-0 after:bottom-0 after:h-1 hover:text-foreground has-checked:font-semibold has-checked:text-foreground has-checked:after:bg-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-inset"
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

export { TabStrip }
