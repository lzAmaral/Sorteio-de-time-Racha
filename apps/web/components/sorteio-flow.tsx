"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  canSwap,
  drawTeams,
  formatWhatsApp,
  parseList,
  playersFromAttendance,
  splitReserves,
  swapPlayers,
  VESTS,
  whatsAppShareUrl,
  type DrawMode,
  type Player,
  type Team,
  type Vest,
} from "@racha/core";
import { Minus, Plus } from "lucide-react";
import { Hero } from "@/components/hero";
import { PlayerRow } from "@/components/player-row";
import { TeamBlock, type SwapState } from "@/components/team-block";
import { ActionBar } from "@/components/ui/action-bar";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { VestPicker } from "@/components/vest-picker";
import { takeDrawList, type DrawList } from "@/features/presenca/draw-list";
import { cn } from "@/lib/utils";

type Step = "lista" | "config" | "resultado";

interface StoredNote {
  skill: number;
  gk: boolean;
}

const NOTES_KEY = "racha:notas";
const CONFIG_KEY = "racha:config";
const DRAFT_KEY = "racha:lista";

/**
 * A lista que está sendo montada nesta aba. Sobrevive a recarregar e avisa quando a de um jogo
 * chega por cima. Some quando a aba fecha.
 */
interface Draft {
  rawText: string;
  players: Player[];
  /** O jogo, quando veio da lista de presença. */
  game: Game | null;
  /** Mudou à mão: trazer a lista do jogo de novo perderia algo. */
  isEdited: boolean;
}

type Game = Pick<DrawList, "token" | "title">;

const EMPTY_DRAFT: Draft = { rawText: "", players: [], game: null, isEdited: false };

const PLACEHOLDER = "1. Dudu (gol)\n2. Rafael\n3. Neto\n4. Bruno\nReservas: Tiago";

/** Com menos do que isso fora da reserva, não há dois times. */
const MIN_PLAYERS = 4;

function loadNotes(): Record<string, StoredNote> {
  try {
    return JSON.parse(localStorage.getItem(NOTES_KEY) ?? "{}");
  } catch {
    return {};
  }
}

function saveNote(player: Player) {
  const notes = loadNotes();
  notes[player.name.toLowerCase()] = {
    skill: player.skill,
    gk: player.isGoalkeeper,
  };
  save("localStorage", NOTES_KEY, notes);
}

/** Grava, ou apaga com `null`. Navegador que não deixa gravar não pode parar o sorteio. */
function save(area: "localStorage" | "sessionStorage", key: string, value: unknown) {
  try {
    if (value === null) window[area].removeItem(key);
    else window[area].setItem(key, JSON.stringify(value));
  } catch {
    // Vale enquanto a página estiver aberta.
  }
}

function loadDraft(): Draft | null {
  try {
    const draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null") as Draft | null;
    return draft?.players.length || draft?.rawText ? draft : null;
  } catch {
    return null;
  }
}

/** A lista de presença como lista do sorteio, com as notas que já estão neste aparelho. */
function draftFrom({ confirmed, waitlist, ...game }: DrawList): Draft {
  const notes = loadNotes();
  const skillOf = (name: string) => notes[name.toLowerCase()]?.skill;
  return {
    ...EMPTY_DRAFT,
    players: playersFromAttendance({ confirmed, waitlist }, skillOf),
    game,
  };
}

export function SorteioFlow() {
  const [step, setStep] = useState<Step>("lista");
  const [rawText, setRawText] = useState("");
  /** Voltou ao texto com a lista já lida. Sem jogadores, o texto é sempre o que aparece. */
  const [isEditingText, setEditingText] = useState(false);
  /** O que dizer embaixo do texto quando colar ou ler não deu certo. */
  const [textProblem, setTextProblem] = useState<"paste" | "empty" | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  /** Jogador com os controles abertos na lista. */
  const [openId, setOpenId] = useState<string | null>(null);
  const [teamCount, setTeamCount] = useState(2);
  const [mode, setMode] = useState<DrawMode>("balanced");
  /** A cor de cada time, na ordem deles. */
  const [vests, setVests] = useState<readonly Vest[]>(VESTS);
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [copied, setCopied] = useState(false);
  const [newName, setNewName] = useState("");
  /** Jogo da lista de presença, no lugar da lista colada. */
  const [game, setGame] = useState<Game | null>(null);
  const [isEdited, setEdited] = useState(false);
  /** A lista de um jogo chegou, e já havia outra sendo montada: a pessoa escolhe. */
  const [arrival, setArrival] = useState<{ incoming: Draft; current: Draft } | null>(null);
  const [isRestored, setRestored] = useState(false);
  /** Jogador em "modo troca" (primeiro toque). */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** Jogador que recebeu toque inválido: treme e fica vermelho. */
  const [blockedId, setBlockedId] = useState<string | null>(null);
  const [swapMessage, setSwapMessage] = useState<string | null>(null);
  /** Geração do PNG em andamento (botão "Mandar imagem"). */
  const [imageBusy, setImageBusy] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const idCounter = useRef(0);
  const textField = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const blockedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messageTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      const config = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? "null");
      if (config?.teamCount >= 2) setTeamCount(config.teamCount);
      if (config?.mode === "random" || config?.mode === "balanced") {
        setMode(config.mode);
      }
    } catch {
      // config corrompida: segue com defaults
    }
  }, []);

  useEffect(() => {
    save("localStorage", CONFIG_KEY, { teamCount, mode });
  }, [teamCount, mode]);

  function open(draft: Draft) {
    setRawText(draft.rawText);
    setPlayers(draft.players);
    setGame(draft.game);
    setEdited(draft.isEdited);
    setArrival(null);
  }

  // Antes de pintar: quem vem da lista de presença já encontra os jogadores.
  useLayoutEffect(() => {
    const current = loadDraft();
    const list = takeDrawList();
    const incoming = list && draftFrom(list);
    const isUpdate = current?.game?.token === list?.token && !current?.isEdited;
    if (incoming && current && !isUpdate) setArrival({ incoming, current });
    else if (incoming ?? current) open((incoming ?? current)!);
    setRestored(true);
  }, []);

  useEffect(() => {
    if (!isRestored || arrival) return;
    const isEmpty = players.length === 0 && !rawText;
    save("sessionStorage", DRAFT_KEY, isEmpty ? null : { rawText, players, game, isEdited });
  }, [isRestored, arrival, rawText, players, game, isEdited]);

  /** O texto mudou: a lista lida antes não vale mais. */
  function changeText(text: string) {
    setRawText(text);
    setPlayers([]);
    setTextProblem(null);
  }

  function readList(text: string) {
    const notes = loadNotes();
    const read = parseList(text).map((p) => {
      const note = notes[p.name.toLowerCase()];
      if (!note) return p;
      return {
        ...p,
        skill: p.skillExplicit ? p.skill : note.skill,
        isGoalkeeper: p.isGoalkeeper || note.gk,
      };
    });
    setPlayers(read);
    if (read.length > 0) showPlayers();
    else setTextProblem("empty");
  }

  async function pasteList() {
    let text = "";
    try {
      text = await navigator.clipboard.readText();
    } catch {
      // O navegador não deixou: a pessoa cola com o dedo.
    }
    if (text.trim()) {
      changeText(text);
      readList(text);
    } else {
      setTextProblem("paste");
      textField.current?.focus();
    }
  }

  function showPlayers() {
    setEditingText(false);
    setOpenId(null);
    goTo("lista");
  }

  function updatePlayer(id: string, patch: Partial<Player>) {
    // A nota volta sozinha com o nome; o resto, não.
    if (patch.skill === undefined) setEdited(true);
    setPlayers((current) =>
      current.map((p) => {
        if (p.id !== id) return p;
        const updated = { ...p, ...patch };
        saveNote(updated);
        return updated;
      }),
    );
  }

  function addPlayer() {
    const name = newName.trim();
    if (!name) return;
    const note = loadNotes()[name.toLowerCase()];
    setPlayers((current) => [
      ...current,
      {
        id: `manual-${idCounter.current++}`,
        name,
        skill: note?.skill ?? 3,
        isGoalkeeper: note?.gk ?? false,
      },
    ]);
    setNewName("");
    setEdited(true);
  }

  function removePlayer(id: string) {
    setPlayers((current) => current.filter((p) => p.id !== id));
    setEdited(true);
    // O botão tocado sumiu: sem isto, quem usa teclado volta ao topo da página.
    list.current?.focus({ preventScroll: true });
  }

  useEffect(
    () => () => {
      if (blockedTimer.current) clearTimeout(blockedTimer.current);
      if (messageTimer.current) clearTimeout(messageTimer.current);
    },
    [],
  );

  /** Zera o modo troca. Usado ao cancelar e a cada mudança de etapa. */
  function clearSwapState() {
    setSelectedId(null);
    setBlockedId(null);
    setSwapMessage(null);
    if (blockedTimer.current) clearTimeout(blockedTimer.current);
    if (messageTimer.current) clearTimeout(messageTimer.current);
  }

  function flashMessage(text: string) {
    setSwapMessage(text);
    if (messageTimer.current) clearTimeout(messageTimer.current);
    messageTimer.current = setTimeout(() => setSwapMessage(null), 2600);
  }

  function sortear() {
    // Novo sorteio a partir de `players`: descarta qualquer ajuste manual.
    // Reservas ficam fora do sorteio (issue #5) — só aparecem no resultado.
    setTeams(
      drawTeams(splitReserves(players).active, { teamCount, mode }).map((team, i) => ({
        ...team,
        vest: vests[i]!,
      })),
    );
    goTo("resultado");
    setCopied(false);
    setImageFailed(false);
  }

  /**
   * Tap-tap do ajuste manual (issue #4): 1º toque seleciona, 2º toque em outro
   * time troca, toque no mesmo jogador desseleciona. A regra de validade vive
   * no core (`canSwap`/`swapPlayers`).
   */
  function tapPlayer(player: Player) {
    if (!teams) return;

    if (!selectedId) {
      setSelectedId(player.id);
      setSwapMessage(null);
      return;
    }

    if (selectedId === player.id) {
      clearSwapState();
      return;
    }

    const check = canSwap(teams, selectedId, player.id);
    if (!check.ok) {
      setBlockedId(player.id);
      if (blockedTimer.current) clearTimeout(blockedTimer.current);
      blockedTimer.current = setTimeout(() => setBlockedId(null), 400);
      flashMessage(
        check.code === "mesmo-time"
          ? "Escolha alguém de outro time."
          : `${check.message}.`,
      );
      return;
    }

    setTeams(swapPlayers(teams, selectedId, player.id));
    setSelectedId(null);
    setBlockedId(null);
    setCopied(false);
    flashMessage("Trocado!");
  }

  /**
   * Cada etapa começa do topo. A lista é mais alta que as outras telas: sem isso, quem toca
   * em "Escolher os times" cai no meio das perguntas frequentes.
   */
  function goTo(next: Step) {
    clearSwapState();
    setStep(next);
    window.scrollTo(0, 0);
  }

  async function copyResult() {
    if (!teams) return;
    try {
      await navigator.clipboard.writeText(resultText(teams));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard bloqueado (http/permissão): o usuário ainda tem o botão do WhatsApp
    }
  }

  // Reservas saem do sorteio mas seguem na tela: tudo que fala de tamanho de
  // time conta só os ativos (issue #5).
  const { active: activePlayers, reserves } = splitReserves(players);
  const hasEnough = activePlayers.length >= MIN_PLAYERS;
  /** Texto do zap: times + lista de espera na ordem da lista. */
  function resultText(current: Team[]): string {
    return formatWhatsApp(current, { reserves });
  }

  /**
   * Gera o card PNG do estado ATUAL de `teams` (com as trocas manuais) e
   * entrega pelo share nativo; sem suporte, baixa o arquivo. O renderer entra
   * por import dinâmico pra não pesar no primeiro carregamento (4G ruim).
   */
  async function shareImage() {
    if (!teams || imageBusy) return;
    setImageBusy(true);
    setImageFailed(false);
    try {
      const { renderResultImage, shareResultImage } = await import(
        "@/lib/result-image"
      );
      await shareResultImage(await renderResultImage(teams));
    } catch {
      setImageFailed(true);
    } finally {
      setImageBusy(false);
    }
  }

  const maxTeams = Math.min(8, Math.max(2, Math.floor(activePlayers.length / 2)));

  // Marcar muita gente como reserva pode deixar o número de times salvo maior
  // do que a lista aguenta — reduz sozinho em vez de estourar no sorteio.
  useEffect(() => {
    if (hasEnough) setTeamCount((n) => Math.min(n, maxTeams));
  }, [hasEnough, maxTeams]);

  const drawnPlayers = teams?.flatMap((t) => t.players) ?? [];
  const selectedPlayer = drawnPlayers.find((p) => p.id === selectedId) ?? null;

  function swapStateOf({ id }: Player): SwapState {
    if (id === blockedId) return "blocked";
    if (id === selectedId) return "selected";
    return selectedId && teams && canSwap(teams, selectedId, id).ok ? "available" : "idle";
  }

  if (step === "lista" && !arrival && !game && (isEditingText || players.length === 0)) {
    return (
      <>
        <Hero title="Times equilibrados em segundos" className="-mx-4">
          Cola a lista do grupo e sorteia. De graça e sem conta.
        </Hero>
        <div className="grid gap-2 py-6">
          <Label htmlFor="lista">Lista do grupo</Label>
          <Textarea
            ref={textField}
            id="lista"
            value={rawText}
            onChange={(e) => changeText(e.target.value)}
            placeholder={PLACEHOLDER}
            aria-describedby="lista-ajuda"
            aria-invalid={textProblem === "empty"}
            className="min-h-52 resize-none"
          />
          <p
            id="lista-ajuda"
            role="status"
            className={
              textProblem === "empty"
                ? "font-semibold text-destructive"
                : textProblem
                  ? "font-semibold"
                  : "text-muted-foreground"
            }
          >
            {textProblem === "empty"
              ? "Não achamos nenhum nome. Escreva um jogador por linha."
              : textProblem === "paste"
                ? "O celular não deixou colar por aqui. Segure o dedo no campo e toque em Colar."
                : players.length > 0
                  ? "Se você mudar o texto, a lista é lida de novo: confira as reservas."
                  : "Pode colar com número, emoji e horário. A gente separa os nomes."}
          </p>
          <a
            href="/quadras"
            className="mt-2 flex min-h-14 flex-wrap items-center justify-between gap-x-3 rounded-lg bg-muted px-4 py-3 outline-none hover:bg-muted-pressed focus-visible:ring-2 focus-visible:ring-ring"
          >
            Tem uma quadra? <span className="font-semibold text-link">Alugue pelo celular</span>
          </a>
        </div>
        <ActionBar>
          <Button
            size="lg"
            className="w-full"
            onClick={() => {
              if (!rawText.trim()) void pasteList();
              else if (players.length > 0) showPlayers();
              else readList(rawText);
            }}
          >
            {rawText.trim() ? "Conferir a lista" : "Colar lista"}
          </Button>
        </ActionBar>
      </>
    );
  }

  return (
    <>
      <StepNav current={step} onGo={goTo} />

      {step === "lista" && arrival && <ChooseList {...arrival} onChoose={open} />}

      {step === "lista" && !arrival && (
        <>
          <div className="pt-5 pb-6">
            <h1 className="type-display">{countPlayers(players)}</h1>
            <div className="mt-1 flex items-center justify-between gap-3">
              <p>{rolesOf(players)}</p>
              <Button
                variant="link"
                onClick={() => {
                  if (game) open(EMPTY_DRAFT);
                  else setEditingText(true);
                  goTo("lista");
                }}
              >
                {game ? "Usar outra lista" : "Editar lista"}
              </Button>
            </div>
            {game && (
              <p className="mt-3 rounded-lg bg-muted p-4 break-words">
                <strong>{game.title}.</strong> Quem confirmou presença já está aqui
                {reserves.length > 0 && ", e a fila de espera entrou como reserva"}.
              </p>
            )}
            <p className="mt-3 text-muted-foreground">
              Toque em um jogador para mudar nota, gol ou reserva. As notas só você vê.
            </p>
            <ul
              ref={list}
              tabIndex={-1}
              aria-label="Jogadores"
              className="mt-3 border-t border-divider outline-none"
            >
              {players.map((p) => (
                <PlayerRow
                  key={p.id}
                  player={p}
                  isOpen={openId === p.id}
                  onToggle={() => setOpenId(openId === p.id ? null : p.id)}
                  onChange={(patch) => updatePlayer(p.id, patch)}
                  onRemove={() => removePlayer(p.id)}
                />
              ))}
            </ul>
            <form
              className="mt-6 grid gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                addPlayer();
              }}
            >
              <Label htmlFor="novo-jogador">Chegou mais um?</Label>
              <div className="flex gap-2">
                <Input
                  id="novo-jogador"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nome"
                  autoComplete="off"
                />
                <Button
                  type="submit"
                  variant="outline"
                  className="size-14 px-0"
                  aria-label="Adicionar jogador"
                >
                  <Plus />
                </Button>
              </div>
            </form>
          </div>
          <ActionBar className="flex-col items-stretch">
            {!hasEnough && (
              <p>Faltam jogadores: são pelo menos {MIN_PLAYERS} fora da reserva.</p>
            )}
            <Button size="lg" disabled={!hasEnough} onClick={() => goTo("config")}>
              Escolher os times
            </Button>
          </ActionBar>
        </>
      )}

      {step === "config" && (
        <>
          <div className="grid grid-cols-1 gap-8 pt-5 pb-6">
            <div>
              <div className="flex items-center gap-2">
                <h1 aria-live="polite" className="type-display min-w-0 flex-1">
                  {teamTitle(activePlayers.length, teamCount)}
                </h1>
                <Button
                  variant="outline"
                  className="size-14 px-0"
                  aria-label="Menos um time"
                  disabled={teamCount <= 2}
                  onClick={() => setTeamCount((n) => Math.max(2, n - 1))}
                >
                  <Minus />
                </Button>
                <Button
                  variant="outline"
                  className="size-14 px-0"
                  aria-label="Mais um time"
                  disabled={teamCount >= maxTeams}
                  onClick={() => setTeamCount((n) => Math.min(maxTeams, n + 1))}
                >
                  <Plus />
                </Button>
              </div>
              <p className="mt-3 text-muted-foreground">
                {teamSummary(activePlayers.length, teamCount, reserves.length)}
              </p>
            </div>

            <fieldset className="min-w-0">
              <legend className="type-title mb-2">Como sortear</legend>
              <div className="grid gap-2">
                <ModeOption
                  checked={mode === "balanced"}
                  onChange={() => setMode("balanced")}
                  title="Equilibrado"
                  description="Usa as notas que você deu"
                />
                <ModeOption
                  checked={mode === "random"}
                  onChange={() => setMode("random")}
                  title="Aleatório"
                  description="Pura sorte"
                />
              </div>
            </fieldset>

            <section aria-labelledby="coletes">
              <h2 id="coletes" className="type-title">
                Coletes
              </h2>
              <VestPicker vests={vests} teamCount={teamCount} onChange={setVests} />
            </section>
          </div>
          <ActionBar>
            <Button variant="outline" size="lg" className="px-5" onClick={() => goTo("lista")}>
              Voltar
            </Button>
            <Button size="lg" className="flex-1" onClick={sortear}>
              Sortear times
            </Button>
          </ActionBar>
        </>
      )}

      {step === "resultado" && teams && (
        <>
          <div className="pt-5 pb-6">
            <h1 className="sr-only">Times sorteados</h1>
            <p className="text-muted-foreground">Toque em dois jogadores para trocá-los.</p>
            <div className="mt-3 grid grid-cols-1 gap-3">
              {teams.map((team) => (
                <TeamBlock
                  key={team.vest.name}
                  team={team}
                  stateOf={swapStateOf}
                  onTap={tapPlayer}
                />
              ))}
            </div>
            {reserves.length > 0 && (
              <div className="mt-4 flex items-start justify-between gap-4">
                <p className="min-w-0 break-words">
                  <strong className="mr-2">{reserves.length === 1 ? "Reserva" : "Reservas"}</strong>
                  {reserves.map(({ name, isGoalkeeper }) => name + (isGoalkeeper ? " (gol)" : "")).join(", ")}
                </p>
                <Button variant="link" aria-label="Mudar reservas" onClick={() => goTo("lista")}>
                  Mudar
                </Button>
              </div>
            )}
            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-5">
              <Button variant="link" onClick={sortear}>
                Sortear de novo
              </Button>
              <Button variant="link" onClick={() => goTo("config")}>
                Mudar times
              </Button>
            </div>
          </div>

          <ActionBar className="flex-col items-stretch">
            <SwapStatus
              player={selectedPlayer}
              hasPartner={drawnPlayers.some((p) => swapStateOf(p) === "available")}
              message={
                swapMessage ??
                (imageFailed
                  ? "Não deu para gerar a imagem. Mande o texto, que funciona igual."
                  : null)
              }
              isProblem={swapMessage ? !!selectedPlayer : imageFailed}
              onCancel={clearSwapState}
            />
            {!selectedPlayer && (
              <>
                <a
                  href={whatsAppShareUrl(resultText(teams))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ size: "lg" })}
                >
                  Mandar no zap
                </a>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" className="px-2" loading={imageBusy} onClick={shareImage}>
                    {imageBusy ? "Gerando…" : "Mandar imagem"}
                  </Button>
                  <Button variant="outline" className="px-2" onClick={copyResult}>
                    <span aria-live="polite">{copied ? "Copiado!" : "Copiar texto"}</span>
                  </Button>
                </div>
              </>
            )}
          </ActionBar>
        </>
      )}
    </>
  );
}

/**
 * Durante a troca, a barra de baixo diz quem foi escolhido e como desistir, no lugar dos botões de
 * enviar. O `role="status"` nunca sai da página: leitor de tela só avisa o que muda dentro dele.
 */
function SwapStatus({
  player,
  hasPartner,
  message,
  isProblem,
  onCancel,
}: {
  player: Player | null;
  /** Falso para o único goleiro: ele só troca com outro goleiro. */
  hasPartner: boolean;
  message: string | null;
  isProblem: boolean;
  onCancel: () => void;
}) {
  return (
    <div className={cn("flex items-center gap-3", !player && !message && "sr-only")}>
      <div role="status" className="min-w-0 flex-1">
        {player && <p className="truncate font-semibold">{player.name}</p>}
        {message ? (
          <p className={cn(isProblem && "font-semibold text-destructive")}>{message}</p>
        ) : (
          player && (
            <p>
              {!player.isGoalkeeper
                ? "Toque em alguém de outro time."
                : hasPartner
                  ? "Toque em um goleiro de outro time."
                  : "Não há outro goleiro para trocar."}
            </p>
          )
        )}
      </div>
      {player && (
        <Button variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
      )}
    </div>
  );
}

/** Nenhuma das duas listas se perde sem a pessoa escolher. */
function ChooseList({
  incoming,
  current,
  onChoose,
}: {
  incoming: Draft;
  current: Draft;
  onChoose: (draft: Draft) => void;
}) {
  const names = current.players.map(({ name }) => name);
  return (
    <div className="grid gap-6 pt-5 pb-6">
      <div>
        <h1 className="type-display">Qual lista você quer usar?</h1>
        <p className="mt-3 break-words">
          Você já estava montando uma lista aqui
          {names.length > 0 && `, com ${countPlayers(current.players)}: ${preview(names)}`}. Se trocar,
          ela se perde.
        </p>
      </div>
      <div className="grid gap-2">
        <Button size="lg" onClick={() => onChoose(incoming)}>
          Usar a do jogo, com {countPlayers(incoming.players)}
        </Button>
        <Button variant="outline" size="lg" onClick={() => onChoose(current)}>
          Ficar com a que eu montei
        </Button>
      </div>
    </div>
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const countPlayers = ({ length }: readonly Player[]) => count(length, "jogador", "jogadores");

/** "2 no gol · 1 reserva" */
function rolesOf(players: readonly Player[]): string {
  const reserves = splitReserves(players).reserves.length;
  return [
    `${players.filter((p) => p.isGoalkeeper).length} no gol`,
    reserves > 0 && count(reserves, "reserva", "reservas"),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "Ana, Beto, Caio e mais 9" */
const preview = (names: readonly string[]) =>
  names.length <= 4
    ? names.join(", ")
    : `${names.slice(0, 3).join(", ")} e mais ${names.length - 3}`;

const STEPS: { id: Step; label: string }[] = [
  { id: "lista", label: "Lista" },
  { id: "config", label: "Times" },
  { id: "resultado", label: "Resultado" },
];

/** Onde a pessoa está. Dá para voltar a uma etapa já feita; a próxima abre pelo botão de baixo. */
function StepNav({ current, onGo }: { current: Step; onGo: (step: Step) => void }) {
  const currentIndex = STEPS.findIndex(({ id }) => id === current);
  const item = "relative flex h-13 min-w-11 items-center justify-center rounded-sm px-1.5";
  return (
    <nav aria-label="Etapas" className="-mx-4 border-b px-4">
      <ol className="-mx-1.5 flex gap-2">
        {STEPS.map(({ id, label }, i) => (
          <li key={id}>
            {i < currentIndex ? (
              <button
                type="button"
                onClick={() => onGo(id)}
                className={cn(
                  item,
                  "cursor-pointer text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                )}
              >
                {label}
              </button>
            ) : (
              <span
                aria-current={i === currentIndex ? "step" : undefined}
                className={cn(
                  item,
                  i === currentIndex
                    ? "font-semibold after:absolute after:inset-x-1.5 after:bottom-0 after:h-1 after:bg-foreground"
                    : "text-muted-foreground",
                )}
              >
                {label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** "2 times de 6", "3 times de 4 ou 5" */
function teamTitle(playerCount: number, teamCount: number): string {
  const base = Math.floor(playerCount / teamCount);
  return `${teamCount} times de ${base}${playerCount % teamCount ? ` ou ${base + 1}` : ""}`;
}

/** "13 jogadores e 1 reserva. 1 time fica com 5." */
function teamSummary(playerCount: number, teamCount: number, reserveCount: number): string {
  const extra = playerCount % teamCount;
  return [
    `${count(playerCount, "jogador", "jogadores")}`,
    reserveCount > 0 && ` e ${count(reserveCount, "reserva", "reservas")}`,
    extra > 0 &&
      `. ${count(extra, "time fica", "times ficam")} com ${Math.floor(playerCount / teamCount) + 1}.`,
  ]
    .filter(Boolean)
    .join("");
}

function ModeOption({
  title,
  description,
  ...props
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="group relative flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-4 transition-colors select-none hover:bg-muted has-checked:bg-selected has-checked:text-selected-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2">
      <input
        type="radio"
        name="modo"
        className="size-6 shrink-0 appearance-none rounded-full border border-current bg-clip-content p-1 outline-none checked:bg-current"
        {...props}
      />
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="block text-muted-foreground group-has-checked:text-selected-foreground">
          {description}
        </span>
      </span>
    </label>
  );
}
