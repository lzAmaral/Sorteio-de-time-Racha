import type { Racha } from "@racha/contracts";
import { formatTimeRange } from "@racha/core";
import { cn } from "cn";
import { CourtHeader } from "@/components/ui/court-header";
import { DawnNote } from "@/features/reserva/dawn-note";
import { shortDayLabel } from "@/features/reserva/labels";

/** O topo azul: quando e onde é o jogo, e quantas vagas ainda tem. */
export function RachaHeader({ racha }: { racha: Racha }) {
  const { arena, courtName, startsAt, confirmed, waitlist, maxPlayers } = racha;
  const going = confirmed.length;
  const free = maxPlayers - going;
  const count = `${going} ${going === 1 ? "confirmado" : "confirmados"}`;
  return (
    <CourtHeader title="Vai ter racha">
      <p className="mt-1 font-semibold">
        {shortDayLabel(startsAt)}, {formatTimeRange(racha)}
      </p>
      <DawnNote startsAt={startsAt} />
      <p className="mt-1 break-words">
        {courtName} · {arena.name}
      </p>
      <Spots taken={going} total={maxPlayers} />
      <p className="mt-2 flex justify-between gap-4">
        <span className="font-semibold">
          {going === 0 ? "Ninguém confirmou ainda" : free > 0 ? count : `Lista cheia: ${count}`}
        </span>{" "}
        {free > 0 ? (
          <span>
            {free} {free === 1 ? "vaga" : "vagas"}
          </span>
        ) : (
          waitlist.length > 0 && <span>{waitlist.length} na fila</span>
        )}
      </p>
    </CourtHeader>
  );
}

/** Com 15 em uma fileira, cada bloco ainda tem 18 px de largura em uma tela de 360 px. */
const MAX_IN_ROW = 15;

/**
 * Um bloco por vaga, cheio quando alguém confirma. Passando de 15 vagas, divide em fileiras do
 * mesmo tamanho: 22 são duas de 11, e o máximo, 60, são quatro de 15. O leitor de tela lê a
 * contagem escrita embaixo.
 */
function Spots({ taken, total }: { taken: number; total: number }) {
  const columns = Math.ceil(total / Math.ceil(total / MAX_IN_ROW));
  return (
    <div
      aria-hidden="true"
      className="mt-3 grid gap-1"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: total }, (_, index) => (
        <span
          key={index}
          className={cn(
            "h-4 rounded-[4px] border border-primary-foreground transition-colors",
            index < taken && "bg-primary-foreground",
          )}
        />
      ))}
    </div>
  );
}
