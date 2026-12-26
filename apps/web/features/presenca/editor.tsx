import type { Racha } from "@racha/contracts";
import { cn } from "cn";
import { Check, Hand } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { api, isApiError, messageOf } from "@/lib/api";
import { MaxPlayersSelect } from "./max-players";

/**
 * Tirar nomes e mudar as vagas, para quem reservou. Nada muda até o botão de baixo, que diz o
 * que vai fazer: tocar em um nome só marca, e tirar 100 dá o mesmo trabalho que tirar um.
 */
export function Editor({
  racha: latest,
  bookingToken,
  ownId,
  onSaved,
  onBack,
  onReload,
}: {
  racha: Racha;
  bookingToken: string;
  /** A resposta de quem edita. Para sair, a pessoa troca a própria resposta. */
  ownId?: string;
  onSaved: (racha: Racha) => void;
  onBack: () => void;
  /** A situação do jogo pode ter mudado: a tela confere. */
  onReload: () => void;
}) {
  // A lista fica parada enquanto se edita: se um nome subisse com a chegada de outra resposta,
  // o dedo marcaria o vizinho.
  const [racha] = useState(latest);
  const [maxPlayers, setMaxPlayers] = useState(racha.maxPlayers);
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const [isSaving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);

  const removable = [...racha.confirmed, ...racha.waitlist]
    .map(({ id }) => id)
    .filter((id) => id !== ownId);
  const hasAll = removable.length > 0 && marked.size === removable.length;
  const hasNewLimit = maxPlayers !== racha.maxPlayers;

  function toggle(id: string) {
    const next = new Set(marked);
    if (!next.delete(id)) next.add(id);
    setMarked(next);
  }

  async function save() {
    setSaving(true);
    setFailure(undefined);
    try {
      onSaved(
        await api("PATCH /api/public/bookings/:token/racha", {
          params: { token: bookingToken },
          body: {
            ...(hasNewLimit && { maxPlayers }),
            ...(marked.size > 0 && { removeIds: [...marked] }),
          },
        }),
      );
    } catch (error) {
      setSaving(false);
      setFailure(messageOf(error));
      if (isApiError(error, "invalid_transition")) onReload();
    }
  }

  const names = (players: Racha["confirmed"]) => (
    <Names players={players} ownId={ownId} marked={marked} onToggle={toggle} />
  );
  return (
    <main className="flex flex-1 flex-col gap-6 pt-5">
      <div className="leading-snug">
        <h1
          ref={heading}
          tabIndex={-1}
          className="text-2xl leading-tight font-semibold tracking-tight outline-none"
        >
          Editar a lista
        </h1>
        <p className="mt-1 text-muted-foreground">
          Só quem tem o link da reserva edita. O grupo não vê esta tela.
        </p>
      </div>
      <Field>
        <FieldLabel htmlFor="max-players">Quantos jogam</FieldLabel>
        <MaxPlayersSelect
          id="max-players"
          aria-describedby="max-players-help"
          value={maxPlayers}
          onChange={setMaxPlayers}
        />
        <FieldDescription id="max-players-help">
          Se diminuir, os últimos a confirmar vão para a fila. Se aumentar, entram os primeiros dela.
        </FieldDescription>
      </Field>
      {removable.length > 0 && (
        <section className="border-t pt-5">
          <div className="flex min-h-11 items-center justify-between gap-3">
            <h2 className="font-semibold">Tirar nomes</h2>
            <Button
              variant="outline"
              onClick={() => setMarked(new Set(hasAll ? [] : removable))}
            >
              {hasAll ? "Desmarcar todos" : "Marcar todos"}
            </Button>
          </div>
          <p className="mt-2 leading-snug text-muted-foreground">
            Marque quem vai sair. Quem sai pode confirmar de novo, no fim da lista.
          </p>
          {names(racha.confirmed)}
          {racha.waitlist.length > 0 && (
            <>
              <h3 className="mt-5 font-semibold">Fila de espera</h3>
              {names(racha.waitlist)}
            </>
          )}
        </section>
      )}
      <ActionBar className="mt-auto flex-wrap">
        {failure && <Alert variant="destructive">{failure}</Alert>}
        <Button variant="outline" size="lg" disabled={isSaving} onClick={onBack}>
          Voltar
        </Button>
        <Button
          variant={marked.size > 0 ? "destructive" : "default"}
          size="lg"
          className="flex-1"
          disabled={marked.size === 0 && !hasNewLimit}
          loading={isSaving}
          onClick={save}
        >
          {isSaving ? "Salvando…" : actionLabel(marked.size, hasNewLimit ? maxPlayers : null)}
        </Button>
      </ActionBar>
    </main>
  );
}

/** O botão diz o que vai acontecer. Curto, para caber ao lado do "Voltar" em 320 px. */
function actionLabel(removed: number, maxPlayers: number | null): string {
  if (removed === 0) return maxPlayers === null ? "Salvar" : `Mudar para ${maxPlayers}`;
  if (maxPlayers !== null) return `Tirar ${removed} e salvar`;
  return removed === 1 ? "Tirar 1 nome" : `Tirar ${removed} nomes`;
}

function Names({
  players,
  ownId,
  marked,
  onToggle,
}: {
  players: Racha["confirmed"];
  ownId?: string;
  marked: ReadonlySet<string>;
  onToggle: (id: string) => void;
}) {
  return (
    <ol className="mt-1 divide-y">
      {players.map(({ id, name, goalkeeper }, index) => {
        const isOwn = id === ownId;
        const Row = isOwn ? "div" : "label";
        return (
          <li key={id}>
            <Row
              className={cn(
                "flex min-h-12 items-center gap-3 py-1.5 leading-snug",
                !isOwn && "cursor-pointer",
              )}
            >
              <span className="relative size-6 shrink-0">
                {!isOwn && (
                  <>
                    <input
                      type="checkbox"
                      checked={marked.has(id)}
                      onChange={() => onToggle(id)}
                      className="peer size-6 cursor-[inherit] appearance-none rounded-md border border-input transition-colors outline-none checked:border-selected checked:bg-selected focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    />
                    <Check
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-1 size-4 text-selected-foreground opacity-0 peer-checked:opacity-100"
                    />
                  </>
                )}
              </span>
              <span className="w-5 shrink-0 text-right text-muted-foreground tabular-nums">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1 wrap-anywhere">
                {name}
                {isOwn && <span className="text-muted-foreground"> (você)</span>}
              </span>
              {goalkeeper && (
                <Badge variant="neutral">
                  <Hand /> goleiro
                </Badge>
              )}
            </Row>
          </li>
        );
      })}
    </ol>
  );
}
