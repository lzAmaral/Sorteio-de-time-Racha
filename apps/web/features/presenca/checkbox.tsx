import { Check } from "lucide-react";

/** A caixa de marcar. Vai dentro de um `label` alto: o dedo não precisa acertar os 24 px dela. */
export function Checkbox(props: Omit<React.ComponentProps<"input">, "type" | "className">) {
  return (
    <span className="relative size-6 shrink-0">
      <input
        type="checkbox"
        className="peer size-6 cursor-[inherit] appearance-none rounded-sm border border-input bg-background transition-colors outline-none checked:border-selected checked:bg-selected focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        {...props}
      />
      <Check
        aria-hidden="true"
        className="pointer-events-none absolute inset-0.5 size-5 text-selected-foreground opacity-0 peer-checked:opacity-100"
      />
    </span>
  );
}
