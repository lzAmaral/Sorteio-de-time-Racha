/**
 * Cabeçalhos de segurança de todas as respostas. Fonte única: o Worker os aplica
 * ao que passa por ele, e `scripts/generate-headers.mjs` os grava no `_headers`
 * dos arquivos que a Cloudflare serve sem executar o Worker.
 *
 * CSP completa fica de fora de propósito: o Next injeta scripts inline no HTML
 * estático, e sem nonce (que exige servidor) ou hash por build ela quebraria a
 * hidratação. Por ora a CSP só impede que o site seja aberto dentro de iframe.
 */
export const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  // Outro site recebe só a origem, nunca o caminho: /r/:token tem o token na URL.
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy": "frame-ancestors 'none'",
  // Equivalente ao frame-ancestors para navegadores antigos.
  "X-Frame-Options": "DENY",
};
