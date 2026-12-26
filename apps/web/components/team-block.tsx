import type { Player, Team } from "@racha/core";
import { cn } from "@/lib/utils";

/** Como cada jogador aparece enquanto a pessoa troca dois de lugar. */
export type SwapState = "idle" | "selected" | "available" | "blocked";

/**
 * Um time, na cor do colete. Cada nome é um botão, para trocar à mão. O escolhido inverte as cores
 * e quem pode trocar com ele ganha contorno, então vale para qualquer colete.
 */
export function TeamBlock({
  team: { vest, players },
  stateOf,
  onTap,
}: {
  team: Team;
  stateOf: (player: Player) => SwapState;
  onTap: (player: Player) => void;
}) {
  const style = { "--vest": vest.hex, "--vest-text": vest.textHex } as React.CSSProperties;
  return (
    <section
      aria-label={`Time ${vest.name}`}
      style={style}
      className="rounded-lg border bg-(--vest) p-4 text-(--vest-text)"
    >
      <h2 className="type-display">Time {vest.name}</h2>
      {/* O respiro do botão sai pela lateral, e o nome alinha com o título. */}
      <ul className="-mx-2 mt-2 -mb-2 grid grid-cols-2 gap-1">
        {players.map((player) => {
          const state = stateOf(player);
          const label = `${player.name}${player.isGoalkeeper ? ", goleiro" : ""}`;
          return (
            <li key={player.id} className="min-w-0">
              <button
                type="button"
                onClick={() => onTap(player)}
                aria-pressed={state === "selected"}
                aria-label={
                  state === "selected"
                    ? `${label}: escolhido para troca, toque de novo para cancelar`
                    : `${label}: escolher para troca`
                }
                className={cn(
                  "flex h-11 w-full cursor-pointer items-center gap-1 rounded-sm border border-transparent px-2 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-current focus-visible:ring-inset",
                  state === "available" && "border-current",
                  state === "selected" && "bg-(--vest-text) font-semibold text-(--vest)",
                  state === "blocked" &&
                    "animate-shake border-destructive bg-destructive-bg text-destructive",
                )}
              >
                <span className="truncate">{player.name}</span>
                {player.isGoalkeeper && <span className="shrink-0">(gol)</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
