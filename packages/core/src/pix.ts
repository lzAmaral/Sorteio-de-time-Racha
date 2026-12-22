/**
 * Pix "copia e cola": BR Code estático com o valor embutido.
 *
 * Fontes (Banco Central):
 * - Manual de Padrões para Iniciação do Pix 2.11.0 (18/12/2026), seções 2.5 e 2.6:
 *   https://www.bcb.gov.br/content/estabilidadefinanceira/pix/Regulamento_Pix/II_ManualdePadroesparaIniciacaodoPix.pdf
 * - Manual do BR Code 2.0.1, seção 2.1:
 *   https://www.bcb.gov.br/content/estabilidadefinanceira/spb_docs/ManualBRCode.pdf
 * - Manual Operacional do DICT 8.5, seção 1, e API do DICT 2.13.0 (formato das chaves):
 *   https://www.bcb.gov.br/content/estabilidadefinanceira/pix/Regulamento_Pix/X_ManualOperacionaldoDICT.pdf
 *   https://www.bcb.gov.br/content/estabilidadefinanceira/pix/API-DICT.html
 */

export type PixKeyType = "cpf" | "cnpj" | "telefone" | "email" | "aleatoria";

/**
 * Motivos pelos quais o código Pix não é gerado.
 * - `chave-ambigua`: 11 dígitos sem tipo, que podem ser CPF ou celular.
 * - `chave-invalida`: sem tipo informado, e não parece nenhum dos cinco tipos.
 * - `cpf-invalido`, `cnpj-invalido`: formato ou dígito verificador errado.
 * - `telefone-invalido`: não é celular brasileiro com DDD.
 * - `email-invalido`, `chave-aleatoria-invalida`: fora do formato do DICT.
 * - `nome-invalido`, `cidade-invalida`: sem nenhuma letra ou número aproveitável.
 * - `valor-invalido`: não é inteiro de centavos entre 1 e 999.999.999.999.
 * - `txid-invalido`: não tem de 1 a 25 letras sem acento ou números.
 */
export type PixErrorCode =
  | "chave-ambigua"
  | "chave-invalida"
  | "cpf-invalido"
  | "cnpj-invalido"
  | "telefone-invalido"
  | "email-invalido"
  | "chave-aleatoria-invalida"
  | "nome-invalido"
  | "cidade-invalida"
  | "valor-invalido"
  | "txid-invalido";

/** Erro tipado lançado por `buildPixCode`. Use `code` para decidir o feedback na UI. */
export class PixError extends Error {
  readonly code: PixErrorCode;

  constructor(code: PixErrorCode) {
    super(MESSAGES[code]);
    this.name = "PixError";
    this.code = code;
  }
}

/** Resultado discriminado de `checkPixKey` — permite validar sem try/catch. */
export type PixKeyCheck =
  | { ok: true; type: PixKeyType; key: string }
  | { ok: false; code: PixErrorCode; message: string };

export interface PixCodeInput {
  /** Chave Pix de quem recebe, com ou sem pontuação. */
  key: string;
  /** Tipo da chave. Obrigatório na prática para 11 dígitos (ver `checkPixKey`). */
  keyType?: PixKeyType;
  /** Nome de quem recebe. Perde acentos e é cortado em 25 caracteres. */
  name: string;
  /** Cidade de quem recebe. Perde acentos e é cortada em 15 caracteres. */
  city: string;
  /** Valor em centavos inteiros: R$ 120,00 é `12000`. */
  amountCents: number;
  /** Identificador para conciliação: 1 a 25 letras sem acento ou números. */
  txid?: string;
}

// As mensagens nunca repetem o valor digitado: chave Pix não deve parar em log.
const MESSAGES: Record<PixErrorCode, string> = {
  "chave-ambigua": "Esses 11 números podem ser CPF ou celular: escolha o tipo da chave",
  "chave-invalida": "Chave Pix não reconhecida",
  "cpf-invalido": "CPF inválido: confira os 11 números",
  "cnpj-invalido": "CNPJ inválido: confira os 14 caracteres",
  "telefone-invalido": "Celular inválido: informe DDD e número com 9 dígitos",
  "email-invalido": "E-mail inválido",
  "chave-aleatoria-invalida": "Chave aleatória inválida: copie de novo no app do banco",
  "nome-invalido": "Informe o nome de quem recebe",
  "cidade-invalida": "Informe a cidade de quem recebe",
  "valor-invalido": "Valor inválido: informe um valor maior que zero",
  "txid-invalido": "Identificador inválido: use de 1 a 25 letras sem acento ou números",
};

const KEY_ERRORS: Record<PixKeyType, PixErrorCode> = {
  cpf: "cpf-invalido",
  cnpj: "cnpj-invalido",
  telefone: "telefone-invalido",
  email: "email-invalido",
  aleatoria: "chave-aleatoria-invalida",
};

const GUI = "br.gov.bcb.pix";
/** Valor que o manual manda usar quando não há txid (seção 2.6.2, nota 25). */
const NO_TXID = "***";
const NAME_MAX = 25;
const CITY_MAX = 15;
const EMAIL_MAX = 77;
/** O campo 54 tem 13 posições: "9999999999.99". */
const AMOUNT_MAX_CENTS = 999_999_999_999;

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Expressão da API do DICT, exigindo ponto no domínio como no Manual Operacional. */
const EMAIL =
  /^[a-z0-9.!#$'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
/** Pontuação aceita em documento e telefone, incluindo o hífen especial dos contatos do iPhone. */
const SEPARATORS = /[\s./()\p{Pd}]/gu;
/** Caracteres invisíveis que vêm junto ao copiar e colar. */
const INVISIBLE = /\p{Cf}/gu;

/**
 * Confere a chave e devolve no formato em que ela é gravada no DICT, sem lançar erro.
 *
 * Sem `type`, o tipo só é deduzido quando o formato não deixa dúvida. Onze dígitos
 * podem ser CPF ou celular sem +55, e errar manda o dinheiro para outra pessoa: nesse
 * caso devolve `chave-ambigua`, mesmo que só uma das leituras seja válida (pode ser
 * erro de digitação da outra). A máscara `000.000.000-00`, o `+` e o `(` do DDD
 * contam como tipo informado.
 *
 * Só garante o formato: apenas o banco sabe se a chave existe e de quem ela é.
 */
export function checkPixKey(key: string, type?: PixKeyType): PixKeyCheck {
  const text = key.replace(INVISIBLE, "").trim();
  const resolved = type ?? detectKeyType(text);
  if (resolved === "chave-ambigua" || resolved === "chave-invalida") return fail(resolved);

  const normalized = normalizeKey(text, resolved);
  if (normalized === null) return fail(KEY_ERRORS[resolved]);
  return { ok: true, type: resolved, key: normalized };
}

/**
 * Gera o Pix "copia e cola" (BR Code estático). O mesmo texto serve para o QR Code.
 *
 * Em caso inválido lança `PixError` com `code`; nunca devolve código incompleto.
 * O nome mostrado a quem paga vem do banco, não de `name` (manual, seção 2.6.3).
 */
export function buildPixCode(input: PixCodeInput): string {
  const key = checkPixKey(input.key, input.keyType);
  if (!key.ok) throw new PixError(key.code);

  const name = plainText(input.name, NAME_MAX);
  if (!name) throw new PixError("nome-invalido");
  const city = plainText(input.city, CITY_MAX);
  if (!city) throw new PixError("cidade-invalida");

  const { amountCents, txid } = input;
  if (
    !Number.isInteger(amountCents) ||
    amountCents <= 0 ||
    amountCents > AMOUNT_MAX_CENTS
  ) {
    throw new PixError("valor-invalido");
  }
  if (txid !== undefined && !/^[A-Za-z0-9]{1,25}$/.test(txid)) {
    throw new PixError("txid-invalido");
  }

  const payload =
    field("00", "01") +
    field("26", field("00", GUI) + field("01", key.key)) +
    field("52", "0000") +
    field("53", "986") +
    field("54", formatAmount(amountCents)) +
    field("58", "BR") +
    field("59", name) +
    field("60", city) +
    field("62", field("05", txid ?? NO_TXID)) +
    "6304";
  return payload + crc16(payload);
}

/**
 * Confere se um código Pix está íntegro: campos com o tamanho declarado, conta Pix
 * presente e CRC correto. Pega código cortado ou alterado ao copiar; não garante que
 * a chave exista. Recusa acentos: o tamanho deles muda entre caracteres e bytes.
 */
export function isPixCodeIntact(code: string): boolean {
  if (!/^000201[\x20-\x7e]+$/.test(code)) return false;
  const fields = parseFields(code);
  if (!fields || [...fields.keys()].at(-1) !== "63") return false;
  if (fields.get("63") !== crc16(code.slice(0, -4))) return false;

  let hasPix = false;
  for (const [id, value] of fields) {
    const isAccount = id >= "26" && id <= "51";
    if (!isAccount && id !== "62" && id < "80") continue;
    const inner = parseFields(value);
    if (!inner) return false;
    if (isAccount && inner.get("00")?.toLowerCase() === GUI) hasPix = true;
  }
  return hasPix;
}

function detectKeyType(text: string): PixKeyType | "chave-ambigua" | "chave-invalida" {
  if (text.includes("@")) return "email";
  if (UUID.test(text)) return "aleatoria";
  if (/^[+(]/.test(text)) return "telefone";
  if (/^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(text)) return "cpf";
  const compact = text.replace(SEPARATORS, "");
  if (/^\d{11}$/.test(compact)) return "chave-ambigua";
  return /^[A-Z0-9]{12}\d{2}$/i.test(compact) ? "cnpj" : "chave-invalida";
}

function normalizeKey(text: string, type: PixKeyType): string | null {
  const compact = text.replace(SEPARATORS, "");
  switch (type) {
    case "cpf":
      return /^\d{11}$/.test(compact) && hasValidCheckDigits(compact, 11) ? compact : null;
    case "cnpj": {
      // Alfanumérico desde 07/2026: letras só nas 12 primeiras posições.
      if (!/^[A-Z0-9]{12}\d{2}$/i.test(compact)) return null;
      const cnpj = compact.toUpperCase();
      return hasValidCheckDigits(cnpj, 9) ? cnpj : null;
    }
    case "telefone": {
      const local = /^(?:\+?55)?([1-9]{2}9\d{8})$/.exec(compact)?.[1];
      return local ? `+55${local}` : null;
    }
    case "email":
      return text.length <= EMAIL_MAX && EMAIL.test(text) ? text.toLowerCase() : null;
    case "aleatoria":
      return UUID.test(text) ? text.toLowerCase() : null;
  }
}

/** Confere os dois últimos dígitos e recusa sequência repetida (000.000.000-00 passa na conta). */
function hasValidCheckDigits(document: string, maxWeight: number): boolean {
  if (/^(.)\1+$/.test(document)) return false;
  const base = document.slice(0, -2);
  const first = checkDigit(base, maxWeight);
  return document === base + first + checkDigit(base + first, maxWeight);
}

/**
 * Módulo 11 com pesos de 2 a `maxWeight`, da direita para a esquerda. Letra vale o
 * código ASCII menos 48, como define a Receita para o CNPJ alfanumérico (pergunta 14):
 * https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/publicacoes/perguntas-e-respostas/cnpj/cnpj-alfanumerico.pdf
 */
function checkDigit(base: string, maxWeight: number): string {
  let sum = 0;
  for (let i = 0; i < base.length; i++) {
    const fromRight = base.length - 1 - i;
    sum += (base.charCodeAt(i) - 48) * (2 + (fromRight % (maxWeight - 1)));
  }
  const rest = sum % 11;
  return rest < 2 ? "0" : String(11 - rest);
}

/**
 * Texto sem acento, para o tamanho ser o mesmo em caracteres e em bytes, e só com
 * letras, números e os símbolos da lista do Manual do BR Code 1.0.0. A versão 2 tirou
 * essa restrição; mantemos os símbolos por segurança. O resto vira espaço, como no
 * Manual do DICT (seção 2.3). Devolve vazio se não sobrar letra ou número.
 */
function plainText(raw: string, max: number): string {
  const text = raw
    .normalize("NFKD")
    .replace(/[\p{M}\p{Cf}]/gu, "")
    .replace(/&/g, "E")
    .replace(/[^A-Za-z0-9$%*+\-./:]+/g, " ")
    .trim()
    .slice(0, max)
    .trimEnd();
  return /[A-Za-z0-9]/.test(text) ? text : "";
}

/** Só manipula texto: dividir por 100 abriria espaço para erro de ponto flutuante. */
function formatAmount(cents: number): string {
  const digits = String(cents).padStart(3, "0");
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** Campo no formato do BR Code: identificador, tamanho com dois dígitos e valor. */
function field(id: string, value: string): string {
  return id + String(value.length).padStart(2, "0") + value;
}

/** Lê uma sequência de campos; `null` se sobrar, faltar ou repetir algum. */
function parseFields(text: string): Map<string, string> | null {
  const fields = new Map<string, string>();
  let position = 0;
  while (position < text.length) {
    const header = text.slice(position, position + 4);
    if (!/^\d{4}$/.test(header)) return null;
    const id = header.slice(0, 2);
    const start = position + 4;
    const end = start + Number(header.slice(2));
    if (end === start || end > text.length || fields.has(id)) return null;
    fields.set(id, text.slice(start, end));
    position = end;
  }
  return fields;
}

/** CRC16-CCITT: polinômio 0x1021, valor inicial 0xFFFF, sobre tudo até "6304" inclusive. */
function crc16(text: string): string {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function fail(code: PixErrorCode): PixKeyCheck {
  return { ok: false, code, message: MESSAGES[code] };
}
