import { useState } from "react";
import { VESTS, type Vest } from "@racha/core";
import { Button } from "@/components/ui/button";
import { Option, OptionGroup } from "@/components/ui/option";

/**
 * A cor de cada time. `vests` tem sempre as oito cores, e os primeiros são os dos times: escolher
 * uma cor troca as duas de lugar, então dois times nunca ficam iguais.
 */
export function VestPicker({
  vests,
  teamCount,
  onChange,
}: {
  vests: readonly Vest[];
  teamCount: number;
  onChange: (vests: Vest[]) => void;
}) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  function wear(teamIndex: number, vest: Vest) {
    onChange(
      vests.map((current, i) =>
        i === teamIndex ? vest : current === vest ? vests[teamIndex]! : current,
      ),
    );
  }

  return (
    <ul className="divide-y divide-divider">
      {vests.slice(0, teamCount).map((vest, i) => {
        const isOpen = openIndex === i;
        return (
          <li key={i}>
            <div className="flex min-h-14 items-center gap-3">
              <Swatch vest={vest} />
              <span className="flex-1">{vest.name}</span>
              <Button
                variant="link"
                aria-expanded={isOpen}
                aria-label={isOpen ? undefined : `Trocar cor do time ${vest.name}`}
                onClick={() => setOpenIndex(isOpen ? null : i)}
              >
                {isOpen ? "Pronto" : "Trocar cor"}
              </Button>
            </div>
            {isOpen && (
              <div className="mb-4 rounded-lg bg-muted p-4">
                <OptionGroup legend="Cor do colete">
                  {VESTS.map((option) => (
                    <Option
                      key={option.name}
                      name={`colete-${i}`}
                      className="basis-[calc(50%-0.25rem)] items-start px-3"
                      checked={option === vest}
                      onChange={() => wear(i, option)}
                    >
                      <span className="flex items-center gap-2">
                        <Swatch vest={option} />
                        {option.name}
                      </span>
                    </Option>
                  ))}
                </OptionGroup>
                <p className="mt-3 text-muted-foreground">
                  Se outro time estiver com a cor, os dois trocam.
                </p>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Amostra da cor. A borda branca aparece quando ela está em cima da tinta. */
const Swatch = ({ vest }: { vest: Vest }) => (
  <span
    aria-hidden="true"
    className="size-7 shrink-0 rounded-sm border group-has-checked/option:border-selected-foreground"
    style={{ backgroundColor: vest.hex }}
  />
);
