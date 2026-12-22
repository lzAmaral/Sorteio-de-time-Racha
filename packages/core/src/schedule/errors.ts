/**
 * Motivos de recusa das regras de agenda. Os códigos são estáveis: a API pode
 * devolvê-los e a tela pode decidir o feedback por eles.
 *
 * Recusas de reserva (vêm de `canBook`):
 * - `horario-passado`: o início já passou.
 * - `antecedencia-insuficiente`: falta menos que a antecedência mínima da quadra.
 * - `fora-do-funcionamento`: alguma parte da reserva cai com a quadra fechada.
 * - `horario-ocupado`: sobrepõe uma ocupação.
 *
 * Preço e estado:
 * - `faixa-sem-preco`: alguma parte da reserva não tem preço cadastrado.
 * - `transicao-invalida`: a reserva não pode ir de um estado ao outro.
 *
 * Os demais apontam cadastro ou parâmetro errado.
 */
export type ScheduleErrorCode =
  | "horario-passado"
  | "antecedencia-insuficiente"
  | "fora-do-funcionamento"
  | "horario-ocupado"
  | "faixa-sem-preco"
  | "transicao-invalida"
  | "faixa-invalida"
  | "faixas-sobrepostas"
  | "preco-invalido"
  | "dia-invalido"
  | "data-invalida"
  | "hora-invalida"
  | "hora-inexistente"
  | "fora-da-grade"
  | "duracao-invalida"
  | "antecedencia-invalida"
  | "intervalo-invalido"
  | "periodo-invalido"
  | "instante-invalido"
  | "fuso-invalido";

const MESSAGES: Record<ScheduleErrorCode, string> = {
  "horario-passado": "Esse horário já passou",
  "antecedencia-insuficiente": "Esse horário está muito em cima da hora para reservar",
  "fora-do-funcionamento": "A quadra não funciona durante todo esse horário",
  "horario-ocupado": "Esse horário já está ocupado",
  "faixa-sem-preco": "Há um trecho desse horário sem preço cadastrado",
  "transicao-invalida": "A reserva não pode mudar para esse estado",
  "faixa-invalida": "O início e o fim da faixa não podem ser iguais",
  "faixas-sobrepostas": "Há faixas de horário sobrepostas",
  "preco-invalido": "O preço por hora deve ser um número inteiro de centavos maior que zero",
  "dia-invalido": "Dia da semana inválido",
  "data-invalida": "Data inválida: use AAAA-MM-DD",
  "hora-invalida": "Hora inválida: use HH:MM, de 00:00 a 23:59",
  "hora-inexistente": "Essa hora não existe nesse dia por causa do horário de verão",
  "fora-da-grade": "O horário deve ser em hora cheia ou meia hora",
  "duracao-invalida": "A duração deve ser múltipla de 30 minutos, até 24 horas",
  "antecedencia-invalida": "A antecedência mínima não pode ser negativa",
  "intervalo-invalido": "O fim do intervalo deve ser depois do início",
  "periodo-invalido": "O fim do período não pode ser antes do início",
  "instante-invalido": "Instante inválido: use milissegundos em UTC",
  "fuso-invalido": "Fuso horário inválido",
};

/** Erro tipado das regras de agenda. Use `code` para decidir o feedback na UI. */
export class ScheduleError extends Error {
  readonly code: ScheduleErrorCode;

  constructor(code: ScheduleErrorCode, message: string = MESSAGES[code]) {
    super(message);
    this.name = "ScheduleError";
    this.code = code;
  }
}

/** Resultado discriminado das funções `can*` e `check*` — valida sem try/catch. */
export type ScheduleCheck =
  | { ok: true }
  | { ok: false; code: ScheduleErrorCode; message: string };

export function refuse(code: ScheduleErrorCode): ScheduleCheck {
  return { ok: false, code, message: MESSAGES[code] };
}

/** Roda uma validação que lança `ScheduleError` e devolve o resultado discriminado. */
export function check(validate: () => void): ScheduleCheck {
  try {
    validate();
    return { ok: true };
  } catch (error) {
    if (error instanceof ScheduleError) return refuse(error.code);
    throw error;
  }
}
