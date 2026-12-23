import type { BookingByLink } from "@racha/contracts";
import type { Duration, Start } from "@/features/quadra/arena-page";

/*
 * O que fica só neste aparelho: nome e telefone para a próxima vez, os links das reservas
 * feitas aqui e o pedido em andamento. Nada disso vai para o servidor.
 */

type Area = "localStorage" | "sessionStorage";

/** Para quando o navegador não deixa gravar: vale enquanto a página estiver aberta. */
const memory = new Map<string, unknown>();

function read<T>(area: Area, key: string): T | null {
  if (memory.has(key)) return memory.get(key) as T;
  try {
    const saved = window[area].getItem(key);
    return saved === null ? null : (JSON.parse(saved) as T);
  } catch {
    // Sem acesso, ou conteúdo estragado: como se não houvesse nada.
    return null;
  }
}

/** Grava, ou apaga com `null`. */
function write(area: Area, key: string, value: unknown): void {
  try {
    if (value === null) window[area].removeItem(key);
    else window[area].setItem(key, JSON.stringify(value));
    memory.delete(key);
  } catch {
    memory.set(key, value);
  }
}

// --- Quem reserva ---

export interface Customer {
  name: string;
  phone: string;
}

const CUSTOMER = "racha:cliente";

export const savedCustomer = () => read<Customer>("localStorage", CUSTOMER);
export const saveCustomer = (customer: Customer) => write("localStorage", CUSTOMER, customer);
export const forgetCustomer = () => write("localStorage", CUSTOMER, null);

// --- Reservas feitas neste aparelho ---

export interface SavedBooking {
  token: string;
  slug: string;
  courtName: string;
  startsAt: number;
  endsAt: number;
  /** Já abriu a mensagem para avisar a quadra. */
  notified: boolean;
}

const BOOKINGS = "racha:reservas";

const allBookings = () => read<SavedBooking[]>("localStorage", BOOKINGS) ?? [];

/** As que ainda não terminaram, da mais próxima à mais distante. */
export const savedBookings = (slug: string): SavedBooking[] =>
  allBookings()
    .filter((booking) => booking.slug === slug && booking.endsAt > Date.now())
    .sort((a, b) => a.startsAt - b.startsAt);

export const savedBooking = (token: string) =>
  allBookings().find((booking) => booking.token === token);

const isActive = ({ status, endsAt }: BookingByLink) =>
  (status === "solicitada" || status === "confirmada") && endsAt > Date.now();

/** Guarda a reserva que acabou de ser pedida aqui. */
export function saveBooking(booking: BookingByLink): void {
  const { token, arena, courtName, startsAt, endsAt } = booking;
  const others = allBookings().filter(
    (other) => other.token !== token && other.endsAt > Date.now(),
  );
  const saved = { token, slug: arena.slug, courtName, startsAt, endsAt, notified: false };
  write("localStorage", BOOKINGS, isActive(booking) ? [...others, saved] : others);
}

/**
 * Tira da lista a reserva que não vale mais. Só mexe no que já estava aqui: quem abre um
 * link que recebeu não passa a ter a reserva como sua.
 */
export function refreshSavedBooking(booking: BookingByLink): void {
  if (!savedBooking(booking.token) || isActive(booking)) return;
  const others = allBookings().filter(({ token }) => token !== booking.token);
  write("localStorage", BOOKINGS, others);
}

export function markNotified(token: string): void {
  write(
    "localStorage",
    BOOKINGS,
    allBookings().map((saved) => (saved.token === token ? { ...saved, notified: true } : saved)),
  );
}

// --- Pedido em andamento ---

/** O horário escolhido, do "Continuar" até a resposta da quadra. Sobrevive a recarregar. */
export interface PendingRequest {
  /** Uma por intenção: repetir o envio com ela não cria outra reserva. */
  requestId: string;
  slug: string;
  courtId: string;
  courtName: string;
  durationMinutes: Duration;
  start: Start;
}

const REQUEST = "racha:pedido";

export function pendingRequest(slug: string): PendingRequest | null {
  const request = read<PendingRequest>("sessionStorage", REQUEST);
  return request?.slug === slug ? request : null;
}

/** O mesmo horário mantém a `requestId`: o envio anterior pode ter chegado sem a resposta. */
export function saveRequest(choice: Omit<PendingRequest, "requestId">): void {
  const previous = pendingRequest(choice.slug);
  const isSame =
    previous?.courtId === choice.courtId &&
    previous.durationMinutes === choice.durationMinutes &&
    previous.start.startsAt === choice.start.startsAt;
  const requestId = isSame ? previous.requestId : crypto.randomUUID();
  write("sessionStorage", REQUEST, { ...choice, requestId });
}

export const clearRequest = () => write("sessionStorage", REQUEST, null);

// --- Da tela do pedido para a da reserva ---

/** A resposta do pedido, para a tela seguinte abrir sem esperar a rede. */
export interface Handoff {
  booking: BookingByLink;
  /** O valor que a pessoa viu antes de enviar. */
  expectedPriceCents: number;
}

const HANDOFF = "racha:reserva-nova";

export function readHandoff(token: string): Handoff | null {
  const handoff = read<Handoff>("sessionStorage", HANDOFF);
  return handoff?.booking.token === token ? handoff : null;
}

export const saveHandoff = (handoff: Handoff) => write("sessionStorage", HANDOFF, handoff);
export const clearHandoff = () => write("sessionStorage", HANDOFF, null);
