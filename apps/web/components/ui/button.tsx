import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

/**
 * Tamanhos: 44 px é o mínimo de toque. `sm` e `icon-sm` parecem menores, mas a área de
 * toque invisível (`after`) chega a 44 px; deixe 8 px livres entre um e outro.
 */
const buttonVariants = cva(
  "group/button relative inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-base font-medium whitespace-nowrap transition-colors outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:border-transparent disabled:bg-muted disabled:text-placeholder aria-busy:pointer-events-none aria-busy:before:absolute aria-busy:before:left-2 aria-busy:before:size-3.5 aria-busy:before:animate-spin aria-busy:before:rounded-full aria-busy:before:border-2 aria-busy:before:border-current aria-busy:before:border-r-transparent [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        /** A ação principal. Uma por tela. */
        default:
          "bg-primary font-semibold text-primary-foreground hover:bg-primary-hover active:bg-primary-pressed",
        /** A ação principal quando ela abre o WhatsApp. */
        whatsapp:
          "bg-whatsapp font-semibold text-foreground hover:bg-whatsapp-hover active:bg-whatsapp-hover",
        /** Ligado, em botão que liga e desliga. Desligado é `ghost`. */
        selected: "bg-selected text-selected-foreground hover:bg-selected/85",
        outline:
          "border-border bg-background hover:border-input active:bg-muted aria-expanded:bg-muted",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-border active:bg-border aria-expanded:bg-border",
        ghost:
          "hover:bg-muted active:bg-border disabled:bg-transparent aria-expanded:bg-muted",
        destructive:
          "bg-destructive-bg text-destructive hover:bg-destructive/20 active:bg-destructive/25",
        link: "text-link underline-offset-4 hover:underline",
      },
      size: {
        default: "h-11 gap-2 px-4",
        lg: "h-12 gap-2 px-5",
        sm: "h-9 gap-1.5 px-3 text-sm after:absolute after:inset-x-0 after:-inset-y-1.5",
        icon: "size-11",
        "icon-lg": "size-12 [&_svg:not([class*='size-'])]:size-5",
        "icon-sm": "size-9 after:absolute after:-inset-1.5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  loading = false,
  ...props
}: ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & {
    /** Trava o botão e mostra o giro à esquerda. A largura e o texto não mudam. */
    loading?: boolean
  }) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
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
