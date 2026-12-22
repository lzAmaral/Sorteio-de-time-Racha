"use client"

import * as React from "react"
import { CheckIcon, CopyIcon } from "lucide-react"

import { Button } from "@/components/ui/button"

/**
 * Copia um texto e responde no próprio botão. Se o navegador não deixar, o que acontece
 * dentro de alguns aplicativos, mostra o texto para copiar com o dedo.
 */
function CopyButton({
  text,
  children,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "onClick"> & { text: string }) {
  const [state, setState] = React.useState<"idle" | "copied" | "failed">("idle")

  React.useEffect(() => {
    if (state !== "copied") return
    const timer = setTimeout(() => setState("idle"), 2500)
    return () => clearTimeout(timer)
  }, [state])

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setState("copied")
    } catch {
      setState("failed")
    }
  }

  if (state === "failed") {
    return (
      <p className="w-full rounded-lg bg-muted px-3 py-2.5 text-base wrap-anywhere whitespace-pre-line select-all">
        {text}
      </p>
    )
  }

  return (
    <Button {...props} onClick={copy}>
      {state === "copied" ? <CheckIcon /> : <CopyIcon />}
      <span aria-live="polite">{state === "copied" ? "Copiado" : children}</span>
    </Button>
  )
}

export { CopyButton }
