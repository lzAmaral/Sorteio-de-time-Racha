import { cn } from "cn";
import { Button } from "@/components/ui/button";

/** "Tirar", em texto, ao lado do que sai. O rótulo diz o quê para o leitor de tela. */
export function RemoveButton({
  label,
  children = "Tirar",
  className,
  onClick,
}: {
  /** Começa com a palavra que aparece: "Tirar Society 2". */
  label: string;
  children?: string;
  className?: string;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="link"
      aria-label={label}
      className={cn("min-w-11 justify-end text-destructive hover:text-destructive", className)}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
