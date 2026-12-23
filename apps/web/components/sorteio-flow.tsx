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
  whatsAppShareUrl,
  type DrawMode,
  type Player,
  type Team,
} from "@racha/core";
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Check,
  Clock,
  Copy,
  Dices,
  Hand,
  ImageDown,
  LoaderCircle,
  MessageCircle,
  Minus,
  Plus,
  RefreshCw,
  Scale,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { StarRating } from "@/components/star-rating";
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

const PLACEHOLDER = [
  "Cola aqui a lista, do jeito que ela está no grupo:",
  "",
  "1. Carlão (g)",
  "2. João",
  "3. Pedro - 4",
  "4. Lucas",
  "5. Rafa",
  "Reservas: Tonho",
].join("\n");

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
  const [players, setPlayers] = useState<Player[]>([]);
  const [teamCount, setTeamCount] = useState(2);
  const [mode, setMode] = useState<DrawMode>("balanced");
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
  /** Jogador que recebeu toque inválido — dispara shake + ring vermelho. */
  const [blockedId, setBlockedId] = useState<string | null>(null);
  const [swapMessage, setSwapMessage] = useState<string | null>(null);
  /** Geração do PNG em andamento (botão "Compartilhar imagem"). */
  const [imageBusy, setImageBusy] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const idCounter = useRef(0);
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

  function readList() {
    const parsed = parseList(rawText);
    const notes = loadNotes();
    setPlayers(
      parsed.map((p) => {
        const note = notes[p.name.toLowerCase()];
        if (!note) return p;
        return {
          ...p,
          skill: p.skillExplicit ? p.skill : note.skill,
          isGoalkeeper: p.isGoalkeeper || note.gk,
        };
      }),
    );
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

  useEffect(
    () => () => {
      if (blockedTimer.current) clearTimeout(blockedTimer.current);
      if (messageTimer.current) clearTimeout(messageTimer.current);
    },
    [],
  );

  /** Zera o modo troca. Usado ao sortear de novo, cancelar e sair do passo. */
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
    clearSwapState();
    // Reservas ficam fora do sorteio (issue #5) — só aparecem no resultado.
    setTeams(drawTeams(splitReserves(players).active, { teamCount, mode }));
    goTo("resultado");
    setCopied(false);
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
          ? "Escolhe alguém de outro time"
          : check.message,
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
   * em "Continuar" cai no meio das perguntas frequentes.
   */
  function goTo(next: Step) {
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
  const stepIndex = step === "lista" ? 0 : step === "config" ? 1 : 2;

  // Marcar muita gente como reserva pode deixar o número de times salvo maior
  // do que a lista aguenta — reduz sozinho em vez de estourar no sorteio.
  useEffect(() => {
    if (activePlayers.length >= 4) setTeamCount((n) => Math.min(n, maxTeams));
  }, [activePlayers.length, maxTeams]);

  const selectedPlayer =
    (selectedId &&
      teams?.flatMap((t) => t.players).find((p) => p.id === selectedId)) ||
    null;

  return (
    <div className="flex flex-col gap-4">
      <StepNav current={stepIndex} />

      {step === "lista" && arrival && (
        <ChooseList {...arrival} onChoose={open} />
      )}

      {step === "lista" && !arrival && (
        <>
          {game ? (
            <Card>
              <CardHeader>
                <CardTitle>Lista de presença</CardTitle>
                <CardDescription>
                  {game.title}. Quem confirmou já está aqui embaixo
                  {reserves.length > 0 && ", e a fila de espera entrou como reserva"}.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => open(EMPTY_DRAFT)}
                >
                  Usar outra lista
                </Button>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Cola a lista do grupo</CardTitle>
                <CardDescription>
                  Números, seções de goleiro e de reservas, ✅ de confirmação —
                  pode colar do jeito que estiver.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Textarea
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  onBlur={readList}
                  placeholder={PLACEHOLDER}
                  rows={8}
                  className="resize-none font-mono text-[13px] leading-5"
                />
              </CardContent>
            </Card>
          )}

          {players.length > 0 && (
            <Card size="sm">
              <CardHeader>
                <CardTitle>
                  {players.length} jogadores
                  <Badge variant="secondary" className="ml-2 align-middle">
                    {players.filter((p) => p.isGoalkeeper).length} no gol
                  </Badge>
                  {reserves.length > 0 && (
                    <Badge variant="outline" className="ml-1.5 align-middle gap-1">
                      <Clock className="size-3" />
                      {reserves.length}{" "}
                      {reserves.length === 1 ? "reserva" : "reservas"}
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription>
                  Ajusta as notas (só você vê), marca quem é goleiro e quem é
                  reserva (fica fora do sorteio).
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="divide-y divide-border">
                  {players.map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center gap-1.5 py-1.5"
                    >
                      <Button
                        variant={p.isGoalkeeper ? "selected" : "ghost"}
                        size="icon-sm"
                        className="size-7"
                        aria-label={`${p.name}: alternar goleiro`}
                        onClick={() =>
                          updatePlayer(p.id, { isGoalkeeper: !p.isGoalkeeper })
                        }
                      >
                        <Hand
                          className={cn(!p.isGoalkeeper && "stroke-placeholder")}
                        />
                      </Button>
                      {/* Um toque aqui promove/rebaixa reserva (issue #5). */}
                      <Button
                        variant={p.isReserve ? "selected" : "ghost"}
                        size="icon-sm"
                        className="size-7"
                        aria-label={
                          p.isReserve
                            ? `${p.name}: promover a titular`
                            : `${p.name}: marcar como reserva`
                        }
                        aria-pressed={!!p.isReserve}
                        onClick={() =>
                          updatePlayer(p.id, { isReserve: !p.isReserve })
                        }
                      >
                        <Clock
                          className={cn(!p.isReserve && "stroke-placeholder")}
                        />
                      </Button>
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate text-sm font-medium",
                          p.isReserve && "text-muted-foreground line-through",
                        )}
                      >
                        {p.name}
                      </span>
                      <div className={cn(p.isReserve && "opacity-40")}>
                        <StarRating
                          value={p.skill}
                          onChange={(skill) => updatePlayer(p.id, { skill })}
                        />
                      </div>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remover ${p.name}`}
                        className="size-7 text-placeholder hover:text-destructive"
                        onClick={() => {
                          setPlayers((cur) => cur.filter((x) => x.id !== p.id));
                          setEdited(true);
                        }}
                      >
                        <X />
                      </Button>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex gap-2">
                  <Input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && addPlayer()}
                    placeholder="Chegou mais um? Nome…"
                  />
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Adicionar jogador"
                    onClick={addPlayer}
                  >
                    <Plus />
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {players.length > 0 && activePlayers.length < 4 && (
            <p className="text-center text-xs text-muted-foreground">
              Precisa de pelo menos 4 jogadores fora da reserva pra sortear.
            </p>
          )}

          <Button
            size="lg"
            className="h-11 w-full text-[15px]"
            disabled={activePlayers.length < 4}
            onClick={() => goTo("config")}
          >
            Continuar
            <ArrowRight data-icon="inline-end" />
          </Button>
        </>
      )}

      {step === "config" && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Quantos times?</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-center gap-6 py-2">
                <Button
                  variant="outline"
                  size="icon-lg"
                  className="rounded-full"
                  aria-label="Menos um time"
                  onClick={() => setTeamCount((n) => Math.max(2, n - 1))}
                >
                  <Minus />
                </Button>
                <span className="w-12 text-center text-4xl font-semibold tracking-tight tabular-nums">
                  {teamCount}
                </span>
                <Button
                  variant="outline"
                  size="icon-lg"
                  className="rounded-full"
                  aria-label="Mais um time"
                  onClick={() => setTeamCount((n) => Math.min(maxTeams, n + 1))}
                >
                  <Plus />
                </Button>
              </div>
              <p className="text-center text-sm text-muted-foreground">
                {teamSummary(activePlayers.length, teamCount)}
              </p>
              {reserves.length > 0 && (
                <p className="mt-1 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
                  <Clock className="size-3" />+ {reserves.length}{" "}
                  {reserves.length === 1 ? "reserva" : "reservas"} de fora do
                  sorteio
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Tipo de sorteio</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2">
              <ModeOption
                active={mode === "balanced"}
                onClick={() => setMode("balanced")}
                icon={<Scale className="size-4" />}
                title="Equilibrado"
                subtitle="usa as notas"
              />
              <ModeOption
                active={mode === "random"}
                onClick={() => setMode("random")}
                icon={<Dices className="size-4" />}
                title="Aleatório"
                subtitle="pura sorte"
              />
            </CardContent>
          </Card>

          <Button size="lg" className="h-11 w-full text-[15px]" onClick={sortear}>
            Sortear times
          </Button>
          <Button variant="ghost" onClick={() => goTo("lista")}>
            <ArrowLeft data-icon="inline-start" />
            Voltar pra lista
          </Button>
        </>
      )}

      {step === "resultado" && (
        <>
          <p className="text-xs text-muted-foreground">
            Não concordou? Toca num jogador e depois em alguém de outro time pra
            trocar.
          </p>

          {teams?.map((team) => (
            <Card key={team.vest.name} size="sm" className="pt-0">
              <div className="h-1.5" style={{ background: team.vest.hex }} />
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <span
                    className="size-3.5 rounded-full border border-black/15"
                    style={{ background: team.vest.hex }}
                  />
                  Time {team.vest.name}
                  <Badge variant="secondary" className="ml-auto">
                    {team.players.length} jogadores
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ol className="flex flex-col gap-0.5">
                  {team.players.map((p, i) => {
                    const isSelected = selectedId === p.id;
                    const isBlocked = blockedId === p.id;
                    const unavailable =
                      !!selectedPlayer &&
                      !isSelected &&
                      !!teams &&
                      !canSwap(teams, selectedPlayer.id, p.id).ok;
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => tapPlayer(p)}
                          aria-pressed={isSelected}
                          aria-label={
                            isSelected
                              ? `${p.name}: selecionado para troca, toca de novo pra cancelar`
                              : `${p.name}: selecionar para troca`
                          }
                          className={cn(
                            "flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm transition-colors",
                            isSelected &&
                              "bg-muted ring-2 ring-selected ring-inset",
                            isBlocked &&
                              "animate-shake bg-destructive-bg ring-1 ring-destructive ring-inset",
                            !isSelected && !isBlocked && "hover:bg-muted",
                            unavailable && !isBlocked && "opacity-40",
                          )}
                        >
                          <span className="w-4 text-right text-xs text-muted-foreground tabular-nums">
                            {i + 1}
                          </span>
                          <span className="font-medium">{p.name}</span>
                          {p.isGoalkeeper && (
                            <Badge variant="outline" className="ml-auto gap-1">
                              <Hand className="size-3" />
                              goleiro
                            </Badge>
                          )}
                          {isSelected && (
                            <ArrowLeftRight
                              className={cn(
                                "size-3.5 text-foreground",
                                !p.isGoalkeeper && "ml-auto",
                              )}
                            />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </CardContent>
            </Card>
          ))}

          {reserves.length > 0 && (
            <Card size="sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="size-3.5 text-muted-foreground" />
                  Reservas
                  <Badge variant="secondary" className="ml-auto">
                    {reserves.length} na espera
                  </Badge>
                </CardTitle>
                <CardDescription>
                  Fora do sorteio, na ordem da lista. Pra escalar alguém, volta
                  pra lista e toca no relógio.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ol className="flex flex-col gap-0.5">
                  {reserves.map((p, i) => (
                    <li
                      key={p.id}
                      className="flex items-center gap-3 px-2 py-2 text-sm text-muted-foreground"
                    >
                      <span className="w-4 text-right text-xs tabular-nums">
                        {i + 1}
                      </span>
                      <span className="font-medium">{p.name}</span>
                      {p.isGoalkeeper && (
                        <Badge variant="outline" className="ml-auto gap-1">
                          <Hand className="size-3" />
                          goleiro
                        </Badge>
                      )}
                    </li>
                  ))}
                </ol>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3 w-full"
                  onClick={() => {
                    clearSwapState();
                    goTo("lista");
                  }}
                >
                  <ArrowLeft data-icon="inline-start" />
                  Mexer nas reservas
                </Button>
              </CardContent>
            </Card>
          )}

          {(selectedPlayer || swapMessage) && (
            <div
              className={cn(
                "sticky bottom-2 z-10 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs shadow-sm backdrop-blur",
                blockedId
                  ? "border-destructive/40 bg-destructive-bg text-destructive"
                  : "border-input bg-background text-foreground",
              )}
              role="status"
              aria-live="polite"
            >
              <ArrowLeftRight className="size-3.5 shrink-0" />
              <span className="min-w-0 flex-1">
                {swapMessage ??
                  `${selectedPlayer!.name} selecionado — toca em alguém de outro time`}
              </span>
              {selectedPlayer && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 shrink-0 px-2 text-xs"
                  onClick={clearSwapState}
                >
                  <X data-icon="inline-start" />
                  Cancelar
                </Button>
              )}
            </div>
          )}

          <Button
            variant="outline"
            size="lg"
            className="h-11 w-full"
            disabled={imageBusy}
            onClick={shareImage}
          >
            {imageBusy ? (
              <LoaderCircle data-icon="inline-start" className="animate-spin" />
            ) : (
              <ImageDown data-icon="inline-start" />
            )}
            {imageBusy ? "Gerando imagem…" : "Compartilhar imagem"}
          </Button>
          {imageFailed && (
            <p className="text-xs text-destructive" role="status">
              Não deu pra gerar a imagem agora — manda o texto que funciona
              igual.
            </p>
          )}

          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              size="lg"
              className="h-11"
              onClick={copyResult}
            >
              {copied ? <Check data-icon="inline-start" /> : <Copy data-icon="inline-start" />}
              {copied ? "Copiado!" : "Copiar"}
            </Button>
            <a
              href={teams ? whatsAppShareUrl(resultText(teams)) : "#"}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                buttonVariants({ variant: "whatsapp", size: "lg" }),
                "h-11 px-3",
              )}
            >
              <MessageCircle data-icon="inline-start" />
              Mandar no zap
            </a>
          </div>
          <Button variant="outline" onClick={sortear}>
            <RefreshCw data-icon="inline-start" />
            Sortear de novo
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              clearSwapState();
              goTo("config");
            }}
          >
            <ArrowLeft data-icon="inline-start" />
            Mudar times
          </Button>
        </>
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
    <Card>
      <CardHeader>
        <CardTitle>Qual lista você quer usar?</CardTitle>
        <CardDescription>
          Você já estava montando uma lista aqui
          {names.length > 0 && `, com ${countPlayers(current)}: ${preview(names)}`}
          . Se trocar, ela se perde.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2">
        <Button
          size="lg"
          className="h-auto min-h-12 py-2 whitespace-normal"
          onClick={() => onChoose(incoming)}
        >
          Usar a do jogo, com {countPlayers(incoming)}
        </Button>
        <Button variant="outline" size="lg" onClick={() => onChoose(current)}>
          Ficar com a que eu montei
        </Button>
      </CardContent>
    </Card>
  );
}

const countPlayers = ({ players }: Draft) =>
  `${players.length} ${players.length === 1 ? "jogador" : "jogadores"}`;

/** "Ana, Beto, Caio e mais 9" */
const preview = (names: readonly string[]) =>
  names.length <= 4
    ? names.join(", ")
    : `${names.slice(0, 3).join(", ")} e mais ${names.length - 3}`;

function StepNav({ current }: { current: number }) {
  const steps = ["Lista", "Times", "Resultado"];
  return (
    <nav className="flex items-center gap-1.5" aria-label="Etapas">
      {steps.map((label, i) => (
        <div key={label} className="flex items-center gap-1.5">
          {i > 0 && <div className="h-px w-4 bg-border" />}
          <span
            className={cn(
              "flex items-center gap-1.5 text-xs font-medium",
              i === current ? "text-foreground" : "text-muted-foreground",
            )}
          >
            <span
              className={cn(
                "flex size-5 items-center justify-center rounded-full text-[11px] tabular-nums",
                i < current
                  ? "bg-selected text-selected-foreground"
                  : i === current
                    ? "border border-selected text-foreground"
                    : "border border-border",
              )}
            >
              {i < current ? <Check className="size-3" /> : i + 1}
            </span>
            {label}
          </span>
        </div>
      ))}
    </nav>
  );
}

function teamSummary(playerCount: number, teamCount: number): string {
  const base = Math.floor(playerCount / teamCount);
  const leftover = playerCount % teamCount;
  if (leftover === 0) {
    return `${playerCount} jogadores → ${teamCount} times de ${base}`;
  }
  return `${playerCount} jogadores → ${teamCount} times de ${base} (${leftover} ${
    leftover > 1 ? "times ficam" : "time fica"
  } com ${base + 1})`;
}

function ModeOption({
  active,
  onClick,
  icon,
  title,
  subtitle,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors",
        active
          ? "border-selected bg-muted ring-1 ring-selected"
          : "border-border hover:bg-muted",
      )}
    >
      <span className="flex items-center gap-1.5 text-sm font-medium">
        {icon}
        {title}
      </span>
      <span className="text-xs text-muted-foreground">{subtitle}</span>
    </button>
  );
}
