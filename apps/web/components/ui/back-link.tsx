import type * as React from "react"
import { ChevronLeftIcon } from "lucide-react"
import { cn } from "cn"

import { Button } from "@/components/ui/button"

/** "Voltar aos horários", no alto da tela. Diz para onde volta. Com `render`, é link. */
function BackLink({ className, children, ...props }: React.ComponentProps<typeof Button>) {
  return (
    <Button variant="link" className={cn("-ml-1 h-12 gap-1 self-start my-0", className)} {...props}>
      <ChevronLeftIcon aria-hidden="true" />
      {children}
    </Button>
  )
}

export { BackLink }
