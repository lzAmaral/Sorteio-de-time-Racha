import * as z from "zod";

/**
 * Códigos de erro da API e o status HTTP de cada um. O código é estável e a tela decide
 * por ele; a mensagem é em português e pode ir direto para o usuário.
 */
export const ERROR_STATUS = {
  /** Entrada fora do contrato: JSON quebrado, campo inválido, desconhecido ou grande demais. */
  invalid_input: 400,
  /** Falta entrar na conta. */
  unauthenticated: 401,
  /** Publicar exige mensalidade em dia. */
  subscription_required: 402,
  /** Não existe, ou existe e é de outra conta: a resposta é a mesma, para não revelar. */
  not_found: 404,
  /** Alguém ficou com o horário antes. */
  slot_taken: 409,
  /** A mesma `requestId` já criou outra coisa, com dados diferentes. */
  request_id_reused: 409,
  /** A reserva não pode ir para o estado pedido (ex.: confirmar uma cancelada). */
  invalid_transition: 409,
  /** O prazo do pedido acabou antes da confirmação. */
  request_expired: 409,
  /** O endereço escolhido para a página já é de outra quadra. */
  slug_taken: 409,
  /** A quadra tem reserva futura e não pode ser apagada. */
  court_in_use: 409,
  /** Passou do máximo de quadras, de nomes na lista ou de horários fixos criados no dia. */
  limit_reached: 409,
  /** A página existe, mas não está recebendo pedidos (mensalidade vencida). */
  bookings_paused: 409,
  /** O corpo da requisição passou do limite. */
  payload_too_large: 413,
  /** Horário recusado pelas regras da quadra: fechada, em cima da hora, sem preço, passado. */
  slot_unavailable: 422,
  /** Falta algo para publicar: quadra, funcionamento, preço ou chave Pix. */
  arena_incomplete: 422,
  /**
   * Requisições demais em pouco tempo, do mesmo aparelho ou da mesma rede. Traz
   * `Retry-After`, em segundos: esperar e repetir resolve.
   */
  rate_limited: 429,
  /**
   * Já há pedidos demais, esperando resposta ou feitos em 24 horas, do mesmo telefone ou na
   * quadra toda, ou códigos Pix demais esperando pagamento. Repetir não resolve: em reserva, ofereça o
   * WhatsApp da quadra. `Retry-After` só vem na compra, em que o prazo é conhecido.
   */
  too_many_pending: 429,
  internal_error: 500,
  /** Rota do contrato ainda sem implementação. */
  not_implemented: 501,
  /** A AbacatePay não respondeu ou recusou a cobrança. */
  payment_provider_error: 502,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

/** Formato único de erro de toda a API, menos `/api/auth/*`, que é do better-auth. */
export const errorResponse = z.strictObject({
  error: z.strictObject({
    code: z.enum(Object.keys(ERROR_STATUS) as [ErrorCode, ...ErrorCode[]]),
    message: z.string(),
  }),
});

export type ErrorResponse = z.output<typeof errorResponse>;
