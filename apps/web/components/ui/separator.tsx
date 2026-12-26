"use client"

import { Separator as SeparatorPrimitive } from "@base-ui/react/separator"
import { cn } from "cn"

function Separator({
  className,
  orientation = "horizontal",
  ...props
}: SeparatorPrimitive.Props) {
  return (
    <SeparatorPrimitive
      data-slot="separator"
      orientation={orientation}
      className={cn(
        "shrink-0 bg-divider data-horizontal:h-[1.5px] data-horizontal:w-full data-vertical:w-[1.5px] data-vertical:self-stretch",
        className
      )}
      {...props}
    />
  )
}

export { Separator }
