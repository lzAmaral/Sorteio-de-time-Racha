import type { sendEvent, UsageEventInput } from "@racha/contracts";

/*
 * Métricas de tela. Só `import type` do contrato: o Zod não pode entrar no JavaScript da
 * página. O tipo garante que o caminho e os nomes continuam iguais aos da API.
 */
const PATH: (typeof sendEvent)["path"] = "/api/events";

type Origin = UsageEventInput["origin"];

/** Vale para o `utm_source` do link e para o endereço do site ou app de onde a visita veio. */
const KNOWN_SOURCES: [pattern: RegExp, origin: Origin][] = [
  [/\bwhatsapp\b|^wa\.me$/, "whatsapp"],
  // "ig" é o que o Instagram põe sozinho no link da bio.
  [/\binstagram\b|^ig$/, "instagram"],
  // Só a busca: Gmail e Docs também são do Google, mas viram "outro".
  [/^(www\.)?google\b|\bgooglequicksearchbox$/, "google"],
  [/^indicacao$/, "indicacao"],
];

/** Eventos já enviados desde que a página abriu. */
const sent = new Set<UsageEventInput["name"]>();

/**
 * Registra que a pessoa viu algo. Chame em um `useEffect`: repetir na mesma visita não
 * conta de novo. Não espera resposta e nunca lança: sem rede, a métrica se perde.
 *
 * O WhatsApp quase nunca informa de onde a visita veio. Link divulgado por nós precisa de
 * `?utm_source=whatsapp` (ou `instagram`, `google`, `indicacao`), senão conta como "direto".
 */
export function track(name: UsageEventInput["name"]): void {
  try {
    if (sent.has(name)) return;
    sent.add(name);
    const event: UsageEventInput = {
      requestId: crypto.randomUUID(),
      name,
      origin: visitOrigin(),
    };
    fetch(PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(event),
      // Termina de enviar mesmo se a pessoa sair da página.
      keepalive: true,
      priority: "low",
      // Sem conta e sem o endereço da página, que pode ter um token.
      credentials: "omit",
      referrerPolicy: "no-referrer",
    }).catch(() => {});
  } catch {
    // Navegador antigo ou bloqueio de privacidade: a tela segue sem a métrica.
  }
}

/** Reduz a origem à lista fechada do contrato. O texto original nunca sai daqui. */
function visitOrigin(): Origin {
  // Endereço em que a visita começou: navegar dentro do site apaga o `utm_source` da URL.
  const entry = performance.getEntriesByType("navigation")[0]?.name || location.href;
  const source =
    new URL(entry).searchParams.get("utm_source") ||
    (document.referrer && new URL(document.referrer).hostname);
  if (!source) return "direto";
  return KNOWN_SOURCES.find(([pattern]) => pattern.test(source.toLowerCase()))?.[1] ?? "outro";
}
