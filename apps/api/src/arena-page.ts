import { utcToLocal } from "@racha/core";
import { createDb } from "@racha/db";
import type { Context } from "hono";
import type { AppEnv } from "./env";
import { logFailure } from "./errors";
import { isWithinLimit } from "./middleware/rate-limit";
import { findPublishedArena } from "./modules/arenas";

/**
 * `/q/:slug`, com o nome e a cidade da quadra no título e na prévia do link. O WhatsApp e o
 * Instagram não executam JavaScript, então isso precisa vir pronto no HTML.
 *
 * A página não espera o banco: a consulta corre junto com o arquivo, e o começo do HTML, com
 * o CSS e os scripts, segue para o navegador antes de ela terminar. Quadra que não existe e
 * banco fora do ar entregam a página como o build a gerou, e a tela diz o que houve.
 */
export async function arenaPage(c: Context<AppEnv>): Promise<Response> {
  const url = new URL(c.req.url);
  const slug = c.req.param("slug") ?? "";
  // Quem passou do limite por aparelho recebe a página sem o nome, e não vai ao banco.
  const name = isWithinLimit(c, "RATE_LIMIT_READ").then((isAllowed) =>
    isAllowed ? arenaName(c.env.DB, slug) : null,
  );

  const request = new Request(new URL("/q", url), c.req.raw);
  // O mesmo arquivo vira uma página por quadra: a etiqueta dele não vale para nenhuma, e um
  // 304 deixaria o nome antigo no aparelho.
  request.headers.delete("If-None-Match");
  const file = await c.env.ASSETS.fetch(request);
  const page = new Response(file.body, file);
  page.headers.delete("ETag");
  page.headers.set("Link", preloads(slug, url.searchParams));

  const rewriter = new HTMLRewriter()
    // Passar por aqui já envia o que veio antes. Sem isto, os scripts esperariam o banco.
    .on("script", { element() {} })
    .on("title", {
      async element(title) {
        const text = await name;
        // Escapa sozinho: nome com HTML sai como texto.
        if (text) title.setInnerContent(text);
      },
    });
  for (const tag of [`meta[property="og:title"]`, `meta[name="twitter:title"]`]) {
    rewriter.on(tag, {
      async element(meta) {
        const text = await name;
        if (text) meta.setAttribute("content", escapeText(text));
      },
    });
  }
  return rewriter.transform(page);
}

/** "Arena do Zé, Recife", ou nulo se não dá para saber qual é a quadra. */
async function arenaName(database: D1Database, slug: string): Promise<string | null> {
  try {
    const arena = await findPublishedArena(createDb(database), slug, Date.now());
    return arena ? `${arena.name}, ${arena.city}` : null;
  } catch (error) {
    logFailure(error);
    return null;
  }
}

/** `setAttribute` só escapa a aspa. O resto é seguro ali dentro, mas confunde leitor simples. */
const escapeText = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Pede ao navegador, já no cabeçalho, as duas consultas que a tela faz ao abrir. Elas chegam
 * enquanto o JavaScript baixa: meio segundo a menos no 4G. Precisam ser iguais às da tela
 * (`features/reserva`); se um dia deixarem de ser, ela só busca de novo.
 */
function preloads(slug: string, params: URLSearchParams): string {
  const path = `/api/public/arenas/${encodeURIComponent(slug)}`;
  const urls = [path];
  // Com dia ou duração no endereço, a primeira consulta é outra.
  if (!params.has("dia") && !params.has("duracao")) {
    const today = utcToLocal(Date.now()).date;
    urls.push(`${path}/availability?date=${today}&durationMinutes=60`);
  }
  return urls.map((href) => `<${href}>; rel=preload; as=fetch; crossorigin`).join(", ");
}
