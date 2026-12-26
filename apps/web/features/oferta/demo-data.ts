import type { Arena, Booking } from "@racha/contracts";
import {
  addDays,
  availableStarts,
  bookingPriceCents,
  courtDay,
  localToUtc,
  occupiesCourt,
  weekdayOf,
} from "@racha/core";
import type { Weekday } from "@racha/core";
import type { BookingChoice, OpenDay, Start } from "@/features/quadra/arena-page";

/*
 * A quadra da demonstração. Tudo aqui é inventado, e a tela diz isso o tempo todo. As regras
 * são as de verdade: horários livres e preço saem das mesmas funções que o servidor usa.
 */

const EVERY_DAY: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];

const COURT_ID = "exemplo-society";

export const DEMO_ARENA: Arena = {
  id: "exemplo",
  slug: "exemplo",
  name: "Arena Exemplo",
  city: "Sua cidade",
  address: "Rua do Exemplo, 100",
  whatsapp: "",
  publishedAt: 0,
  paidUntil: null,
  pix: null,
  cancellationPolicy:
    "Cancelando até 24 horas antes, o valor é devolvido. Depois disso, não há devolução.",
  minLeadMinutes: 60,
  holdMinutes: 60,
  courts: [
    {
      id: COURT_ID,
      arenaId: "exemplo",
      name: "Society",
      openingHours: EVERY_DAY.map((weekday) => ({ weekday, start: "17:00", end: "23:00" })),
      priceRules: EVERY_DAY.flatMap((weekday) => [
        { weekday, start: "17:00", end: "18:00", centsPerHour: 9_000 },
        { weekday, start: "18:00", end: "23:00", centsPerHour: 14_000 },
      ]),
    },
  ],
};

const DAYS = 14;

export const demoDays = (today: string): string[] =>
  Array.from({ length: DAYS }, (_, i) => addDays(today, i));

/** Dois jogos por noite, que mudam de um dia para o outro. O primeiro horário fica livre: é o convite. */
const GAMES = [
  [
    { time: "19:00", minutes: 60, name: "Escolinha", origin: "fixo" },
    { time: "20:00", minutes: 60, name: "Racha dos Primos", origin: "fixo" },
  ],
  [
    { time: "18:00", minutes: 60, name: "Turma da Firma", origin: "fixo" },
    { time: "22:00", minutes: 60, name: "Bruno", origin: "manual" },
  ],
] as const;

export const demoGames = (today: string): Booking[] =>
  demoDays(today).flatMap((date) =>
    GAMES[weekdayOf(date) % 2 === 0 ? 0 : 1].map(({ time, minutes, name, origin }) => {
      const startsAt = localToUtc({ date, time });
      return demoBooking({
        id: `${date}-${time}`,
        status: "confirmada",
        origin,
        customerName: name,
        startsAt,
        endsAt: startsAt + minutes * 60_000,
        priceCents: priceOf(startsAt, minutes),
      });
    }),
  );

/** O pedido de quem está testando. */
export const demoRequest = ({ startsAt, endsAt, priceCents }: Start, now: number): Booking =>
  demoBooking({
    id: `pedido-${startsAt}`,
    status: "solicitada",
    origin: "online",
    customerName: "Rafael Souza",
    startsAt,
    endsAt,
    priceCents,
    expiresAt: now + DEMO_ARENA.holdMinutes * 60_000,
  });

const demoBooking = (
  booking: Pick<
    Booking,
    "id" | "status" | "origin" | "customerName" | "startsAt" | "endsAt" | "priceCents"
  > &
    Partial<Booking>,
): Booking => ({
  courtId: COURT_ID,
  customerPhone: null,
  note: null,
  expiresAt: null,
  paidAt: null,
  recurringBookingId: null,
  token: "exemplo",
  createdAt: 0,
  ...booking,
});

const priceOf = (startsAt: number, durationMinutes: number) =>
  bookingPriceCents({ priceRules: DEMO_ARENA.courts[0]!.priceRules, startsAt, durationMinutes });

/** Inícios livres, com preço, já sem o que está na agenda. */
export function demoStarts(
  { date, durationMinutes }: Pick<BookingChoice, "date" | "durationMinutes">,
  bookings: readonly Booking[],
  now: number,
): Start[] {
  return availableStarts({
    openingHours: DEMO_ARENA.courts[0]!.openingHours,
    busy: bookings.filter(({ status }) => occupiesCourt(status)),
    date,
    durationMinutes,
    now,
    minLeadMinutes: DEMO_ARENA.minLeadMinutes,
  }).map((start) => ({ ...start, priceCents: priceOf(start.startsAt, durationMinutes) }));
}

/** O dia como a API devolveria. */
export const demoDay = (date: string, bookings: readonly Booking[], now: number): OpenDay => ({
  open: courtDay({ openingHours: DEMO_ARENA.courts[0]!.openingHours, busy: [], date }).open,
  starts: demoStarts({ date, durationMinutes: 60 }, bookings, now),
  bookableFrom: now + DEMO_ARENA.minLeadMinutes * 60_000,
});

/** Hoje, se ainda dá para escolher; tarde da noite, amanhã. */
export const firstDemoDay = (bookings: readonly Booking[], today: string, now: number): string =>
  demoStarts({ date: today, durationMinutes: 60 }, bookings, now).length >= 3
    ? today
    : addDays(today, 1);

export const DEMO_COURT_ID = COURT_ID;
