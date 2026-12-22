import type * as contracts from "@racha/contracts";
import type { Endpoint, ErrorCode, ErrorResponse } from "@racha/contracts";
import type * as z from "zod";

/*
 * Cliente da API para todas as telas. Do contrato, só `import type`: a rota é um texto que o
 * TypeScript confere, e o Zod não entra no JavaScript da página pública.
 *
 *   const { arenas } = await api("GET /api/arenas");
 *   await api("PATCH /api/arenas/:id", { params: { id }, body: { name } });
 *
 * Qualquer falha é um `ApiError`: `message` vai direto para a tela, e `code` decide o que
 * fazer. Para repetir um POST sem duplicar, mande de novo com a mesma `requestId`.
 */

type Contracts = typeof contracts;
type AnyEndpoint = {
  [Name in keyof Contracts]: Contracts[Name] extends Endpoint ? Contracts[Name] : never;
}[keyof Contracts];
type RouteOf<E> = E extends Endpoint ? `${E["method"]} ${E["path"]}` : never;

/** "MÉTODO /caminho" de todas as rotas do contrato. */
export type ApiRoute = RouteOf<AnyEndpoint>;
type EndpointOf<R extends ApiRoute> = AnyEndpoint extends infer E
  ? E extends Endpoint
    ? RouteOf<E> extends R
      ? E
      : never
    : never
  : never;

type InputPart = "params" | "query" | "body";
type Input<E> = {
  [Part in InputPart as E extends Record<Part, z.ZodType> ? Part : never]: E extends Record<
    Part,
    infer Schema extends z.ZodType
  >
    ? z.input<Schema>
    : never;
};

/** Resposta de uma rota: `ApiOutput<"GET /api/arenas/:id">`. */
export type ApiOutput<R extends ApiRoute> =
  EndpointOf<R> extends { response: infer Schema extends z.ZodType } ? z.output<Schema> : never;

type Options<R extends ApiRoute> = Input<EndpointOf<R>> & { signal?: AbortSignal };
type OptionalWhenEmpty<R extends ApiRoute> = [keyof Input<EndpointOf<R>>] extends [never]
  ? [options?: Options<R>]
  : [options: Options<R>];

/**
 * - `offline`: a requisição não chegou, ou a resposta não voltou. Pode ter sido executada.
 * - `timeout`: passou do tempo. Também pode ter sido executada.
 * - `unexpected`: resposta fora do formato, como a página de login do Wi-Fi.
 */
export type ApiErrorCode = ErrorCode | "offline" | "timeout" | "unexpected";

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  /** Campo recusado, em `invalid_input`: "whatsapp", "openingHours.0.start". */
  readonly field?: string;

  constructor(code: ApiErrorCode, message: string, field?: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.field = field;
  }
}

export const isApiError = (error: unknown, ...codes: ApiErrorCode[]): error is ApiError =>
  error instanceof ApiError && (codes.length === 0 || codes.includes(error.code));

/** Mensagem para a tela, qualquer que seja o erro. */
export const messageOf = (error: unknown): string =>
  error instanceof ApiError ? error.message : UNEXPECTED;

const OFFLINE = "Sem internet. Confira a conexão e tente de novo.";
const TIMEOUT = "A internet está lenta e o envio não terminou. Tente de novo.";
const UNEXPECTED = "Algo deu errado. Tente de novo em instantes.";

/** Tempo para uma tela pequena no 4G ruim. Depois disso, esperar mais não ajuda. */
const TIMEOUT_MS = 15_000;

export async function api<R extends ApiRoute>(
  route: R,
  ...[options]: OptionalWhenEmpty<R>
): Promise<ApiOutput<R>> {
  const { params, query, body, signal } = (options ?? {}) as {
    params?: Record<string, string>;
    query?: Record<string, string | number>;
    body?: unknown;
    signal?: AbortSignal;
  };
  const [method, template] = route.split(" ") as [string, string];
  const path = template.replace(/:(\w+)/g, (_, name: string) =>
    encodeURIComponent(params?.[name] ?? ""),
  );
  const search = query
    ? `?${new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)]))}`
    : "";
  return (await send(method, path + search, { body, signal })) as ApiOutput<R>;
}

/**
 * Envio sem tipos, com o mesmo tratamento de erro. Só para `/api/auth/*`, que é do
 * better-auth e não está no contrato; nas demais rotas, use `api`.
 */
export async function send(
  method: string,
  path: string,
  { body, signal }: { body?: unknown; signal?: AbortSignal } = {},
): Promise<unknown> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener("abort", cancel);
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    cancel();
  }, TIMEOUT_MS);

  try {
    const response = await fetch(path, {
      method,
      signal: controller.signal,
      ...(body !== undefined && {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    });
    // Lê como texto: cair a conexão no meio é diferente de vir algo que não é JSON.
    const data = parseJson(await response.text());
    if (response.ok && data !== undefined) return data;
    throw errorFrom(response.status, data);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (timedOut) throw new ApiError("timeout", TIMEOUT);
    // Quem chamou desistiu (saiu da tela): não é falha para mostrar.
    if (signal?.aborted) throw error;
    throw new ApiError("offline", OFFLINE);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}

/** O texto como JSON, ou `undefined` se não for. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function errorFrom(status: number, data: unknown): ApiError {
  const error = (data as Partial<ErrorResponse> | null | undefined)?.error;
  if (!error?.code || !error.message) {
    // O better-auth responde em inglês e em outro formato.
    return status === 429
      ? new ApiError("rate_limited", "Muitas tentativas. Espere um pouco e tente de novo.")
      : new ApiError("unexpected", UNEXPECTED);
  }
  // A API escreve "campo: motivo"; o nome do campo é do código, não da tela.
  const [, field, reason] =
    (error.code === "invalid_input" && /^([\w.]+): ([^]+)$/.exec(error.message)) || [];
  return new ApiError(error.code, reason ?? error.message, field);
}
