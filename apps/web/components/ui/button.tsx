import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

/**
 * Tamanhos: `lg` (56 px) é a ação da tela; o padrão (48 px) é o resto. `link` e `icon` ocupam
 * 44 px, o mínimo de toque.
 */
const variants = cva(
  "group/button relative inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent text-base font-semibold whitespace-nowrap transition-colors outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:border-muted-foreground disabled:bg-background disabled:text-muted-foreground aria-busy:pointer-events-none aria-busy:before:absolute aria-busy:before:left-2 aria-busy:before:size-3.5 aria-busy:before:animate-spin aria-busy:before:rounded-full aria-busy:before:border-2 aria-busy:before:border-current aria-busy:before:border-r-transparent [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        /** A ação principal. Uma por tela. */
        default:
          "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-pressed",
        /** Ligado, em botão que liga e desliga. Desligado é `outline`. */
        selected: "border-selected bg-selected text-selected-foreground",
        outline: "border-border bg-background hover:bg-muted active:bg-muted-pressed",
        ghost:
          "hover:bg-muted active:bg-muted-pressed disabled:border-transparent disabled:bg-transparent",
        /** Recusar, cancelar, tirar. */
        destructive:
          "border-destructive bg-background text-destructive hover:bg-destructive-bg active:bg-destructive-bg",
        /** Ação de texto. Alinha com o texto em volta: o respiro do toque não ocupa a tela. */
        link: "text-link hover:text-primary-pressed hover:underline hover:underline-offset-4 disabled:border-transparent disabled:bg-transparent",
        /** No topo azul: menu e voltar. */
        court:
          "text-primary-foreground hover:bg-primary-hover active:bg-primary-pressed focus-visible:ring-primary-foreground focus-visible:ring-offset-0 disabled:border-transparent disabled:bg-transparent",
      },
      size: {
        default: "h-12 gap-2 px-4",
        lg: "h-14 gap-2 px-6",
        icon: "size-11",
      },
    },
    compoundVariants: [{ variant: "link", size: "default", className: "-my-2.5 h-11 px-0" }],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

/** Para dar cara de botão a um link. O `cn` decide quem vale quando duas classes se repetem. */
const buttonVariants = (props?: Parameters<typeof variants>[0]) => cn(variants(props))

function Button({
  className,
  variant = "default",
  size = "default",
  loading = false,
  ...props
}: ButtonPrimitive.Props &
  VariantProps<typeof variants> & {
    /** Trava o botão e mostra o giro à esquerda. A largura e o texto não mudam. */
    loading?: boolean
  }) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={buttonVariants({ variant, size, className })}
      {...props}
      {...(loading && {
        disabled: true,
        focusableWhenDisabled: true,
        "aria-busy": true,
      })}
    />
  )
}

export { Button, buttonVariants }
