import { BOOKING_STATUSES } from "@racha/core";
import * as z from "zod";
import {
  blockStart,
  byId,
  bySlug,
  byToken,
  cents,
  daysBetween,
  durationMinutes,
  id,
  instant,
  localDate,
  localTime,
  notEmpty,
  personName,
  phone,
  plannedDate,
  requestId,
  slug,
  storedPhone,
  text,
  token,
  weekday,
} from "./common";
import { endpoint } from "./endpoint";

/** Durações oferecidas na página pública. O dono, na agenda, usa qualquer uma da grade. */
export const PUBLIC_DURATIONS = [60, 90, 120, 150, 180] as const;

/** Até quantos dias à frente a página pública aceita pedido. Quem confere é a rota. */
export const PUBLIC_WINDOW_DAYS = 60;

/** Maior período de uma consulta da agenda: um mês inteiro. */
export const MAX_AGENDA_DAYS = 31;

/** Maior período de um horário fixo: um ano, ou 53 datas. */
export const MAX_RECURRING_DAYS = 366;

/**
 * Maior duração de um horário fixo. Cada meia hora ocupa uma linha por data no banco: um ano
 * de 24 horas gravaria milhares de uma vez. Dia inteiro se lança como reserva manual.
 */
export const MAX_RECURRING_MINUTES = 4 * 60;

export const bookingStatus = z.enum(BOOKING_STATUSES);

const publicDuration = z.literal(PUBLIC_DURATIONS);
const customer = { customerName: personName(60), customerPhone: phone };

// --- Público ---

export const availabilityQuery = z.strictObject({
  /** Dia de funcionamento, como em `availableStarts`: a madrugada é da noite anterior. */
  date: localDate,
  /** Vem da URL como texto. */
  durationMinutes: z.coerce.number().pipe(publicDuration),
});

/** Os inícios livres e quando cada quadra abre. O que ocupa os demais nunca aparece. */
export const availability = z.strictObject({
  date: localDate,
  durationMinutes: publicDuration,
  /** Agora mais a antecedência da quadra: antes disso não dá mais para reservar. */
  bookableFrom: instant,
  courts: z.array(
    z.strictObject({
      courtId: id,
      /** Em ordem, com as faixas coladas já juntas. Vazio: fechada no dia. */
      open: z.array(z.strictObject({ startsAt: instant, endsAt: instant })),
      starts: z.array(
        z.strictObject({
          startsAt: instant,
          endsAt: instant,
          /** Dia e hora locais. `date` diferente do pedido é madrugada do dia seguinte. */
          date: localDate,
          time: localTime,
          priceCents: cents,
        }),
      ),
    }),
  ),
});

export const publicBookingInput = z.strictObject({
  requestId,
  courtId: id,
  startsAt: blockStart,
  durationMinutes: publicDuration,
  ...customer,
});

/**
 * A reserva para quem tem o link. Nome e telefone de quem reservou ficam de fora: o link
 * pode ser encaminhado.
 */
export const bookingByLink = z.strictObject({
  token,
  /** Já considera o prazo: pedido vencido chega como `expirada`. */
  status: bookingStatus,
  arena: z.strictObject({
    slug,
    name: z.string(),
    address: z.string().nullable(),
    whatsapp: storedPhone,
    cancellationPolicy: z.string().nullable(),
  }),
  courtName: z.string(),
  startsAt: instant,
  endsAt: instant,
  priceCents: cents,
  /** Prazo do pedido; nulo se não vence. */
  expiresAt: instant.nullable(),
  paid: z.boolean(),
  /** Pix da quadra. Nulo quando não há o que pagar. */
  pix: z.strictObject({ code: z.string(), receiverName: z.string() }).nullable(),
  /** Link da lista de presença, se já foi criada. */
  rachaToken: token.nullable(),
});

export const getAvailability = endpoint({
  method: "GET",
  path: "/api/public/arenas/:slug/availability",
  access: "public",
  params: bySlug,
  query: availabilityQuery,
  response: availability,
});

/**
 * Erros próprios: `slot_taken`, `slot_unavailable`, `bookings_paused`, `too_many_pending`,
 * `request_id_reused`.
 */
export const requestBooking = endpoint({
  method: "POST",
  path: "/api/public/arenas/:slug/bookings",
  access: "public",
  params: bySlug,
  body: publicBookingInput,
  response: bookingByLink,
  status: 201,
});

export const getBookingByLink = endpoint({
  method: "GET",
  path: "/api/public/bookings/:token",
  access: "public",
  params: byToken,
  response: bookingByLink,
});

/** Cancelar de novo devolve a mesma reserva. Erros próprios: `invalid_transition`. */
export const cancelBookingByLink = endpoint({
  method: "POST",
  path: "/api/public/bookings/:token/cancel",
  access: "public",
  params: byToken,
  response: bookingByLink,
});

// --- Dono da quadra ---

/** A reserva como o dono vê, com os dados de quem reservou. */
export const booking = z.strictObject({
  id,
  courtId: id,
  /** Já considera o prazo: pedido vencido chega como `expirada`. */
  status: bookingStatus,
  origin: z.enum(["online", "manual", "fixo"]),
  startsAt: instant,
  endsAt: instant,
  customerName: z.string(),
  customerPhone: storedPhone.nullable(),
  note: z.string().nullable(),
  priceCents: cents,
  expiresAt: instant.nullable(),
  paidAt: instant.nullable(),
  recurringBookingId: id.nullable(),
  /** Para o dono mandar o link ao cliente: /reserva/:token. */
  token,
  createdAt: instant,
});

export const agendaQuery = z
  .strictObject({ from: plannedDate, until: plannedDate })
  .refine(({ from, until }) => fitsPeriod(from, until, MAX_AGENDA_DAYS), {
    error: `Escolha um período de até ${MAX_AGENDA_DAYS} dias`,
    path: ["until"],
  });

export const agenda = z.strictObject({
  /** Reservas que começam no período, em ordem, em todos os estados. */
  bookings: z.array(booking),
  /** Pedidos esperando resposta, de qualquer data, do prazo mais curto ao mais longo. */
  pending: z.array(booking),
});

const manualDetails = {
  /** O dono escreve para si mesmo: "Escolinha", "Manutenção". */
  customerName: text(60),
  customerPhone: phone.nullable().default(null),
  note: text(200).nullable().default(null),
  /** Sem valor, o servidor calcula pela tabela de preços. */
  priceCents: cents.optional(),
};

/** Reserva feita por telefone ou no balcão. Já nasce confirmada. */
export const manualBookingInput = z.strictObject({
  requestId,
  courtId: id,
  startsAt: blockStart,
  durationMinutes,
  ...manualDetails,
});

/**
 * "Desfazer" recusa ou cancelamento não é uma transição: o horário já pode ser de outro.
 * A tela segura o envio por alguns segundos e só então chama a rota.
 */
export const bookingPatch = z
  .strictObject({
    status: bookingStatus.exclude(["solicitada", "expirada"]),
    paid: z.boolean(),
    note: text(200).nullable(),
  })
  .partial()
  .refine(...notEmpty);

export const recurringBookingInput = z
  .strictObject({
    requestId,
    courtId: id,
    weekday,
    time: localTime,
    durationMinutes: durationMinutes.max(MAX_RECURRING_MINUTES, {
      error: `O horário fixo vai até ${MAX_RECURRING_MINUTES / 60} horas`,
    }),
    from: plannedDate,
    until: plannedDate,
    ...manualDetails,
    /**
     * Falso: se alguma data não estiver livre, nada é criado e a resposta mostra quais.
     * Verdadeiro: cria as livres e pula as outras.
     */
    skipConflicts: z.boolean().default(false),
  })
  .refine(({ from, until }) => fitsPeriod(from, until, MAX_RECURRING_DAYS), {
    error: `Escolha um período de até ${MAX_RECURRING_DAYS} dias`,
    path: ["until"],
  });

/** Situação de cada data do período, como em `weeklyOccurrences`. */
const occurrences = z.array(
  z.strictObject({
    date: localDate,
    status: z.enum(["livre", "conflito", "hora-inexistente"]),
  }),
);

export const recurringBookingResult = z.discriminatedUnion("created", [
  z.strictObject({ created: z.literal(true), id, occurrences }),
  z.strictObject({ created: z.literal(false), occurrences }),
]);

export const getAgenda = endpoint({
  method: "GET",
  path: "/api/arenas/:id/bookings",
  access: { ownerOf: "arena" },
  params: byId,
  query: agendaQuery,
  response: agenda,
});

/** `courtId` precisa ser desta arena. Erros próprios: `slot_taken`, `slot_unavailable`. */
export const createManualBooking = endpoint({
  method: "POST",
  path: "/api/arenas/:id/bookings",
  access: { ownerOf: "arena" },
  params: byId,
  body: manualBookingInput,
  response: booking,
  status: 201,
});

/** Erros próprios: `invalid_transition`, `request_expired`. */
export const updateBooking = endpoint({
  method: "PATCH",
  path: "/api/bookings/:id",
  access: { ownerOf: "booking" },
  params: byId,
  body: bookingPatch,
  response: booking,
});

/**
 * `courtId` precisa ser desta arena. Conflito não é erro: volta em `occurrences`. Erros
 * próprios: `limit_reached`, se a arena criou horários fixos demais em 24 horas.
 */
export const createRecurringBooking = endpoint({
  method: "POST",
  path: "/api/arenas/:id/recurring-bookings",
  access: { ownerOf: "arena" },
  params: byId,
  body: recurringBookingInput,
  response: recurringBookingResult,
});

/** Cancela as datas futuras e mantém as que já passaram. */
export const deleteRecurringBooking = endpoint({
  method: "DELETE",
  path: "/api/recurring-bookings/:id",
  access: { ownerOf: "recurringBooking" },
  params: byId,
  response: z.strictObject({ id, cancelledCount: z.int() }),
});

function fitsPeriod(from: string, until: string, maxDays: number): boolean {
  const days = daysBetween(from, until);
  return days >= 1 && days <= maxDays;
}

export type Availability = z.output<typeof availability>;
export type PublicBookingInput = z.input<typeof publicBookingInput>;
export type BookingByLink = z.output<typeof bookingByLink>;
export type Booking = z.output<typeof booking>;
export type Agenda = z.output<typeof agenda>;
export type ManualBookingInput = z.input<typeof manualBookingInput>;
export type BookingPatch = z.input<typeof bookingPatch>;
export type RecurringBookingInput = z.input<typeof recurringBookingInput>;
export type RecurringBookingResult = z.output<typeof recurringBookingResult>;
