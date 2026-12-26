import { useEffect, useId, useRef } from "react";
import type { Player } from "@racha/core";
import { Button } from "@/components/ui/button";
import { Option, OptionGroup } from "@/components/ui/option";
import { cn } from "@/lib/utils";

const SKILLS = [1, 2, 3, 4, 5];

/**
 * Um jogador da lista. A linha inteira é um alvo só, e o toque abre os controles logo abaixo: em
 * 360 px não cabem cinco notas, goleiro, reserva e remover com 44 px cada na mesma linha.
 */
export function PlayerRow({
  player,
  isOpen,
  onToggle,
  onChange,
  onRemove,
}: {
  player: Player;
  isOpen: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<Player>) => void;
  onRemove: () => void;
}) {
  const { name, skill, isGoalkeeper, isReserve = false } = player;
  const id = useId();
  const item = useRef<HTMLLIElement>(null);
  // Perto do fim da tela, os controles abririam atrás da barra de baixo.
  useEffect(() => {
    if (isOpen) item.current?.scrollIntoView({ block: "nearest" });
  }, [isOpen]);
  return (
    <li ref={item} className="scroll-mt-4 scroll-mb-28 border-b border-divider">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={isOpen ? id : undefined}
        onClick={onToggle}
        className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-sm py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <span className={cn("min-w-0 flex-1", isOpen ? "font-semibold break-words" : "truncate")}>
          {name}
        </span>
        {(isGoalkeeper || isReserve) && (
          <span className="shrink-0 font-semibold text-muted-foreground">
            {[isGoalkeeper && "gol", isReserve && "reserva"].filter(Boolean).join(" · ")}
          </span>
        )}
        <SkillMarks skill={skill} />
      </button>
      {isOpen && (
        <div
          id={id}
          role="group"
          aria-label={`Ajustar ${name}`}
          className="mb-4 grid gap-4 rounded-lg bg-muted p-4"
        >
          <OptionGroup legend="Nota, de 1 a 5">
            {SKILLS.map((value) => (
              <Option
                key={value}
                name={id}
                className="flex-1 px-0"
                checked={value === skill}
                onChange={() => onChange({ skill: value })}
              >
                {value}
              </Option>
            ))}
          </OptionGroup>
          <div className="grid grid-cols-3 gap-2">
            <Button
              variant={isGoalkeeper ? "selected" : "outline"}
              className="px-2"
              aria-pressed={isGoalkeeper}
              onClick={() => onChange({ isGoalkeeper: !isGoalkeeper })}
            >
              Goleiro
            </Button>
            <Button
              variant={isReserve ? "selected" : "outline"}
              className="px-2"
              aria-pressed={isReserve}
              onClick={() => onChange({ isReserve: !isReserve })}
            >
              Reserva
            </Button>
            <Button variant="destructive" className="px-2" onClick={onRemove}>
              Remover
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

/** A nota de relance. Quem muda são os botões que o toque na linha abre. */
function SkillMarks({ skill }: { skill: number }) {
  return (
    <span className="flex shrink-0 gap-1">
      <span className="sr-only">nota {skill} de 5</span>
      {SKILLS.map((value) => (
        <span
          key={value}
          aria-hidden="true"
          className={cn("size-3 rounded-[3px] border", value <= skill && "bg-foreground")}
        />
      ))}
    </span>
  );
}
