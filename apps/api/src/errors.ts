import { ERROR_STATUS } from "@racha/contracts";
import type { ErrorCode, ErrorResponse } from "@racha/contracts";
import { DrizzleQueryError } from "drizzle-orm";
import type { Context } from "hono";

const MESSAGES: Record<ErrorCode, string> = {
  invalid_input: "Confira os dados enviados.",
  unauthenticated: "Entre na sua conta para continuar.",
  subscription_required: "É preciso ter a mensalidade em dia.",
  not_found: "Não encontrado.",
  slot_taken: "Esse horário acabou de ser reservado. Escolha outro.",
  request_id_reused: "Esse pedido já foi enviado com outros dados. Comece de novo.",
  invalid_transition: "A reserva não pode mudar para esse estado.",
  request_expired: "O prazo desse pedido acabou.",
  slug_taken: "Esse endereço já está em uso. Escolha outro.",
  court_in_use: "Essa quadra tem reservas futuras.",
  limit_reached: "Você chegou ao limite.",
  bookings_paused: "Essa quadra não está recebendo reservas pela página.",
  payload_too_large: "Os dados enviados passaram do tamanho permitido.",
  slot_unavailable: "Esse horário não está disponível.",
  arena_incomplete: "Complete o cadastro antes de publicar.",
  rate_limited: "Muitas tentativas. Espere um minuto e tente de novo.",
  too_many_pending: "Há pedidos demais esperando resposta.",
  internal_error: "Algo deu errado. Tente de novo em instantes.",
  not_implemented: "Essa função ainda não está pronta.",
  payment_provider_error: "O pagamento está fora do ar. Tente de novo em instantes.",
};

/**
 * Erro que vira resposta. Lance de qualquer ponto da rota:
 * `throw new ApiError("slot_taken")`. A mensagem vai para o usuário, então não inclua
 * dado pessoal nem detalhe interno. `retryAfter`, em segundos, vira o cabeçalho
 * `Retry-After`: só informe se esperar resolver.
 */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly retryAfter?: number;

  constructor(code: ErrorCode, message: string = MESSAGES[code], retryAfter?: number) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export function errorJson(c: Context, { code, message, retryAfter }: ApiError) {
  const body: ErrorResponse = { error: { code, message } };
  if (retryAfter !== undefined) c.header("Retry-After", String(retryAfter));
  return c.json(body, ERROR_STATUS[code]);
}

/**
 * Registra a falha sem dado pessoal: a mensagem do Drizzle traz os parâmetros da consulta,
 * com nome e telefone, então só a causa e o SQL (com `?`) vão para o log.
 */
export function logFailure(error: unknown): void {
  if (error instanceof DrizzleQueryError) {
    console.error("Falha no banco:", error.cause?.message, "|", error.query);
  } else {
    console.error(error);
  }
}
