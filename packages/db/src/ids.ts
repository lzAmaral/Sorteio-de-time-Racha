const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
const LENGTH = 25;
/** Maior múltiplo de 36 que cabe em um byte: acima dele o sorteio ficaria viciado. */
const FAIR_LIMIT = 252;

/**
 * Identificador aleatório de 25 letras minúsculas e números (129 bits). Serve para
 * ID, token público e `txid` do Pix, que aceita no máximo 25 letras ou números.
 */
export function newId(): string {
  let id = "";
  while (id.length < LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(LENGTH))) {
      if (byte < FAIR_LIMIT && id.length < LENGTH) id += ALPHABET[byte % 36];
    }
  }
  return id;
}
