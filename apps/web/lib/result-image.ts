import type { Team } from "@racha/core";
import { SITE_NAME } from "@/lib/site";

/**
 * Card de imagem do resultado (issue #3), desenhado em canvas puro — sem
 * html-to-image: o layout é simples (topo + N times) e assim não há
 * bug de fonte/CORS nem dependência nova.
 *
 * REGRA INEGOCIÁVEL: as notas dos jogadores NUNCA entram na imagem
 * (nota é privada do organizador — ADR-0003). Só nome, posição e colete.
 */

const BLUE = "#1846d6"; // --primary
const INK = "#14171f"; // --foreground
const WHITE = "#ffffff"; // --background

/*
 * Medidas em pixels da imagem final. São as da tela de 360 px vezes 3: o que a pessoa vê no
 * resultado é o que chega no grupo.
 */
const WIDTH = 1080;
const MARGIN = 48;
const GAP = 36;
const HEADER_HEIGHT = 252;
const FOOTER_HEIGHT = 108;
const BLOCK_PADDING = 48;
const BLOCK_RADIUS = 36;
/** Do topo do bloco até a primeira linha de nomes. */
const TEAM_NAME_HEIGHT = 162;
const ROW_HEIGHT = 84;
const BORDER = 4.5;

const TITLE_SIZE = 102;
const TEXT_SIZE = 48;

interface TeamBox {
  team: Team;
  y: number;
  height: number;
}

/** Onde cada time entra, com os nomes em duas colunas, e a altura da imagem. */
function layout(teams: readonly Team[]): { height: number; boxes: TeamBox[] } {
  let y = HEADER_HEIGHT + GAP;
  const boxes = teams.map((team) => {
    const rows = Math.ceil(team.players.length / 2);
    const box = { team, y, height: TEAM_NAME_HEIGHT + rows * ROW_HEIGHT + BLOCK_PADDING - 18 };
    y += box.height + GAP;
    return box;
  });
  return { height: y - GAP + FOOTER_HEIGHT, boxes };
}

/** "Quinta-feira, 20 de novembro de 2026" */
function dateLabel(date = new Date()): string {
  const text = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * A letra da página. O título sai condensado, como na tela; onde o canvas não conhece
 * `fontStretch`, sai na largura normal, que também cabe.
 */
function setFont(ctx: CanvasRenderingContext2D, style: "title" | "text" | "strong") {
  const family = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
  const size = style === "title" ? TITLE_SIZE : TEXT_SIZE;
  const weight = { title: 700, strong: 600, text: 400 }[style];
  ctx.font = `${weight} ${size}px ${family}`;
  if ("fontStretch" in ctx) ctx.fontStretch = style === "title" ? "extra-condensed" : "normal";
}

/** Corta o texto com "…" se ele não couber na largura disponível. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > max) {
    cut = cut.slice(0, -1);
  }
  return `${cut.trimEnd()}…`;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  { x, y, w, h }: { x: number; y: number; w: number; h: number },
) {
  const r = BLOCK_RADIUS;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawTeam(ctx: CanvasRenderingContext2D, { team, y, height }: TeamBox) {
  const { vest, players } = team;
  const boxWidth = WIDTH - MARGIN * 2;
  roundRectPath(ctx, { x: MARGIN, y, w: boxWidth, h: height });
  ctx.fillStyle = vest.hex;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = BORDER;
  ctx.stroke();

  const left = MARGIN + BLOCK_PADDING;
  ctx.fillStyle = vest.textHex;
  setFont(ctx, "title");
  ctx.fillText(`Time ${vest.name}`, left, y + 96);

  const columnGap = 24;
  const columnWidth = (boxWidth - BLOCK_PADDING * 2 - columnGap) / 2;
  setFont(ctx, "text");
  players.forEach((player, i) => {
    const suffix = player.isGoalkeeper ? " (gol)" : "";
    const name = fit(ctx, player.name, columnWidth - ctx.measureText(suffix).width);
    ctx.fillText(
      name + suffix,
      left + (i % 2) * (columnWidth + columnGap),
      y + TEAM_NAME_HEIGHT + (Math.floor(i / 2) + 0.5) * ROW_HEIGHT,
    );
  });
}

/** Gera o PNG do resultado atual (inclui as trocas manuais já aplicadas). */
export async function renderResultImage(teams: readonly Team[]): Promise<Blob> {
  const { height, boxes } = layout(teams);
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas 2d indisponível");
  ctx.textBaseline = "middle";

  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, WIDTH, height);

  ctx.fillStyle = BLUE;
  ctx.fillRect(0, 0, WIDTH, HEADER_HEIGHT);
  ctx.fillStyle = WHITE;
  setFont(ctx, "title");
  ctx.fillText("Sorteio do racha", MARGIN, 102);
  setFont(ctx, "text");
  ctx.fillText(dateLabel(), MARGIN, 184);

  for (const box of boxes) drawTeam(ctx, box);

  ctx.fillStyle = INK;
  setFont(ctx, "strong");
  ctx.fillText(SITE_NAME, MARGIN, height - FOOTER_HEIGHT / 2);
  ctx.textAlign = "right";
  setFont(ctx, "text");
  ctx.fillText("vaiterracha.app", WIDTH - MARGIN, height - FOOTER_HEIGHT / 2);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw new Error("falha ao gerar o PNG");
  return blob;
}

const FILENAME = "sorteio-do-racha.png";

/**
 * Share nativo quando o navegador aceita arquivo (Chrome Android, Safari iOS);
 * senão baixa o PNG (desktop).
 */
export async function shareResultImage(blob: Blob): Promise<void> {
  const file = new File([blob], FILENAME, { type: "image/png" });

  if (
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file], title: SITE_NAME });
      return;
    } catch (error) {
      // Usuário fechou a folha de compartilhamento: não é erro, nem baixa.
      if (error instanceof DOMException && error.name === "AbortError") return;
      // Qualquer outra falha do share nativo cai no download.
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = FILENAME;
  link.click();
  URL.revokeObjectURL(url);
}
