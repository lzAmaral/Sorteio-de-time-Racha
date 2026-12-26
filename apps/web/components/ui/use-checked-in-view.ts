"use client"

import * as React from "react"

/** Desliza a fileira até o item marcado, que pode ter mudado sem toque nela. */
export function useCheckedInView<Element extends HTMLElement>(value: unknown) {
  const strip = React.useRef<Element>(null)
  React.useEffect(() => {
    const checked = strip.current?.querySelector("input:checked")?.parentElement
    if (!strip.current || !checked) return
    // `scrollIntoView` também rolaria a página, se a fileira já tivesse saído da tela.
    const [item, visible] = [checked.getBoundingClientRect(), strip.current.getBoundingClientRect()]
    if (item.left < visible.left || item.right > visible.right) {
      strip.current.scrollLeft += item.left - visible.left - 16
    }
  }, [value])
  return strip
}
