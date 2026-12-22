/**
 * Cabeçalhos de segurança de todas as respostas. Fonte única: o Worker os aplica
 * ao que passa por ele, e `scripts/generate-headers.mjs` os grava no `_headers`
 * dos arquivos que a Cloudflare serve sem executar o Worker.
 *
 * A CSP não está aqui porque muda por página: veja `pageCsp`.
 */
export const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  // Outro site recebe só a origem, nunca o caminho: /r/:token e /reserva/:token têm o token
  // na URL.
  "Referrer-Policy": "strict-origin-when-cross-origin",
  // Nada aqui usa estes recursos; código injetado também não consegue pedir.
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  // Equivalente ao frame-ancestors para navegadores antigos.
  "X-Frame-Options": "DENY",
};

/** Resposta da API: aberta direto no navegador, não carrega nem executa nada. */
export const API_CSP = "default-src 'none'; frame-ancestors 'none'";

/**
 * Página que chegou ao Worker sem a CSP dela. Não deve acontecer, mas uma CSP fechada aqui
 * deixaria a página da quadra em branco; esta só impede que ela abra dentro de outro site.
 */
export const FALLBACK_CSP = "frame-ancestors 'none'";

/**
 * CSP de uma página do site. Só executam os arquivos deste site e os scripts embutidos que o
 * Next gerou no build, reconhecidos pelo hash. É o que ela protege de verdade: se um dia um
 * texto vindo de fora (nome de quadra, de cliente) virar HTML por engano, o script dentro dele
 * não roda, nem consegue mandar dado para outro site.
 *
 * `style-src` aceita estilo embutido, que as bibliotecas de tela injetam. Estilo não executa
 * código.
 */
export const pageCsp = (scriptHashes: readonly string[]) =>
  [
    "default-src 'self'",
    ["script-src 'self'", ...scriptHashes].join(" "),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
