import type { Booking } from "@racha/contracts";
import { bookingMessage, firstName, utcToLocal } from "@racha/core";
import { useEffect, useRef, useState } from "react";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { BackLink } from "@/components/ui/back-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CourtHeader } from "@/components/ui/court-header";
import { BookingFacts, PixWarning, StatusBadge } from "@/features/agenda/booking-parts";
import { DayList } from "@/features/agenda/day-list";
import { courtAgenda, courtName, longDay, whenOf } from "@/features/agenda/model";
import { PendingList } from "@/features/agenda/pending-list";
import { ArenaPage, BookingSummary, fittingDuration } from "@/features/quadra/arena-page";
import type { BookingChoice, Start } from "@/features/quadra/arena-page";
import {
  DEMO_ARENA,
  DEMO_COURT_ID,
  demoDay,
  demoDays,
  demoGames,
  demoRequest,
  demoStarts,
  firstDemoDay,
} from "./demo-data";

/** Em que ponto está: a página do cliente, a agenda do dono, a reserva aberta ou o fim. */
type Stage = "client" | "agenda" | "detail" | "done";

/**
 * A reserva do começo ao fim, com as peças de verdade e nenhuma chamada à API: a pessoa pede um
 * horário como cliente e responde como dono.
 *
 * O detalhe da reserva é refeito aqui porque o da agenda (`booking-detail.tsx`) grava no
 * servidor. Se os botões de lá mudarem, mude os daqui.
 */
export default function DemoFlow() {
  const [now] = useState(() => Date.now());
  const today = utcToLocal(now).date;
  const [bookings, setBookings] = useState(() => demoGames(today));
  const [stage, setStage] = useState<Stage>("client");
  const [openedId, setOpenedId] = useState<string>();
  const [choice, setChoice] = useState<BookingChoice>(() => ({
    date: firstDemoDay(bookings, today, now),
    courtId: DEMO_COURT_ID,
    durationMinutes: 60,
    startsAt: null,
  }));
  const top = useStageTop(stage);

  const opened = bookings.find(({ id }) => id === openedId);
  const request = bookings.find(({ status }) => status === "solicitada");

  function askFor(start: Start) {
    const booking = demoRequest(start, now);
    setBookings([...bookings.filter(({ id }) => id !== booking.id), booking]);
    setStage("agenda");
  }

  function open({ id }: Booking) {
    setOpenedId(id);
    setStage("detail");
  }

  function answer(status: "confirmada" | "recusada", isPaid = false) {
    setBookings(
      bookings.map((booking) =>
        booking.id === openedId ? { ...booking, status, paidAt: isPaid ? now : null } : booking,
      ),
    );
    setStage("done");
  }

  function restart() {
    setChoice({ ...choice, startsAt: null });
    setStage("client");
  }

  return (
    <div>
      <div
        ref={top}
        role="status"
        tabIndex={-1}
        className="flex min-h-14 items-center gap-3 bg-selected px-4 py-2 text-selected-foreground outline-none"
      >
        <Badge size="sm">Exemplo</Badge>
        <span className="font-semibold">
          {stage === "client" ? "Você é o cliente" : "Agora você é o dono"}
        </span>
      </div>
      <div key={stage} className="animate-in px-4 duration-200 fade-in">
        {stage === "client" && (
          <Client
            today={today}
            now={now}
            bookings={bookings}
            choice={choice}
            onChange={(change) => setChoice({ ...choice, startsAt: null, ...change })}
            onAsk={askFor}
          />
        )}
        {stage === "agenda" && (
          <Agenda
            today={today}
            now={now}
            date={choice.date}
            bookings={bookings}
            request={request}
            onOpen={open}
          />
        )}
        {stage === "detail" && opened && (
          <Detail
            booking={opened}
            today={today}
            now={now}
            onBack={() => setStage("agenda")}
            onAnswer={answer}
          />
        )}
        {stage === "done" && opened && <Done booking={opened} onRestart={restart} />}
      </div>
    </div>
  );
}

/** Ao mudar de tela, o foco e a rolagem voltam ao topo: o botão tocado já não existe. */
function useStageTop(stage: Stage) {
  const top = useRef<HTMLDivElement>(null);
  const shown = useRef(stage);
  useEffect(() => {
    if (shown.current === stage) return;
    shown.current = stage;
    const bar = top.current!;
    bar.focus({ preventScroll: true });
    if (bar.getBoundingClientRect().top < 0) bar.scrollIntoView({ block: "start" });
  }, [stage]);
  return top;
}

function Client({
  today,
  now,
  bookings,
  choice,
  onChange,
  onAsk,
}: {
  today: string;
  now: number;
  bookings: readonly Booking[];
  choice: BookingChoice;
  onChange: (change: Partial<BookingChoice>) => void;
  onAsk: (start: Start) => void;
}) {
  const day = demoDay(choice.date, bookings, now);
  const durationMinutes = fittingDuration(choice, day);
  const start =
    durationMinutes === null
      ? undefined
      : demoStarts({ ...choice, durationMinutes }, bookings, now).find(
          ({ startsAt }) => startsAt === choice.startsAt,
        );
  return (
    <>
      <div>
        <ArenaPage
          arena={DEMO_ARENA}
          today={today}
          days={demoDays(today)}
          choice={choice}
          onChange={onChange}
          day={day}
          titleAs="h3"
        />
      </div>
      <ActionBar>
        <div className="min-w-0 flex-1" aria-live="polite">
          <BookingSummary start={start} today={today} />
        </div>
        <Button size="lg" disabled={!start} onClick={() => start && onAsk(start)}>
          Reservar
        </Button>
      </ActionBar>
    </>
  );
}

function Agenda({
  today,
  now,
  date,
  bookings,
  request,
  onOpen,
}: {
  today: string;
  now: number;
  date: string;
  bookings: readonly Booking[];
  request: Booking | undefined;
  onOpen: (booking: Booking) => void;
}) {
  const [isFreeTouched, setFreeTouched] = useState(false);
  const hint = useRef<HTMLDivElement>(null);
  // Com chaves: navegador novo devolve uma Promise aqui, e o React a chamaria ao sair da tela.
  useEffect(() => {
    hint.current?.scrollIntoView({ block: "nearest" });
  }, [isFreeTouched]);
  return (
    <>
      <CourtHeader as="h3" title={DEMO_ARENA.name} />
      <div className="grid grid-cols-1 gap-6 py-4">
        {request && (
          <p>
            Rafael escolheu o horário, escreveu nome e celular e te avisou no WhatsApp. O pedido está
            na sua agenda. <strong>Toque nele.</strong>
          </p>
        )}
        <PendingList
          arena={DEMO_ARENA}
          pending={request ? [request] : []}
          gone={[]}
          today={today}
          now={now}
          onOpen={onOpen}
          onDismiss={() => {}}
        />
        <section aria-label="Agenda do dia" className="grid grid-cols-1 gap-3">
          <h4 className="type-title">{longDay(date, today)}</h4>
          <DayList
            day={courtAgenda(DEMO_ARENA.courts[0]!, bookings, date)}
            date={date}
            now={now}
            highlightId={request?.id}
            onOpen={onOpen}
            onPick={() => setFreeTouched(true)}
          />
          {isFreeTouched && (
            <div ref={hint} className="scroll-mb-4">
              <Alert title="Reserva de quem ligou">
                Na sua agenda, tocar em um horário livre anota a reserva de quem ligou ou passou no balcão.
              </Alert>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function Detail({
  booking,
  today,
  now,
  onBack,
  onAnswer,
}: {
  booking: Booking;
  today: string;
  now: number;
  onBack: () => void;
  onAnswer: (status: "confirmada" | "recusada", isPaid?: boolean) => void;
}) {
  return (
    <div className="grid grid-cols-1 pt-1 pb-4">
      <BackLink className="justify-self-start" onClick={onBack}>
        Voltar à agenda
      </BackLink>
      <div className="mt-2">
        <StatusBadge booking={booking} now={now} />
      </div>
      <h3 className="type-display mt-2">{whenOf(DEMO_ARENA, booking, today).hours}</h3>
      <BookingFacts arena={DEMO_ARENA} booking={booking} today={today} />
      <p className="type-title mt-6">{booking.customerName}</p>

      {booking.status === "solicitada" && (
        <div className="mt-6 grid gap-2">
          <PixWarning />
          <Button size="lg" className="mt-2" onClick={() => onAnswer("confirmada", true)}>
            O Pix caiu, confirmar
          </Button>
          <Button size="lg" variant="outline" onClick={() => onAnswer("confirmada")}>
            Confirmar sem Pix
          </Button>
          <Button
            variant="link"
            className="my-0 text-destructive hover:text-destructive"
            onClick={() => onAnswer("recusada")}
          >
            Recusar pedido
          </Button>
        </div>
      )}
    </div>
  );
}

/** O que a resposta muda para os dois lados. "Montar minha página" já está na barra da oferta. */
function Done({ booking, onRestart }: { booking: Booking; onRestart: () => void }) {
  const { status, customerName, courtId, startsAt, endsAt } = booking;
  const isConfirmed = status === "confirmada";
  return (
    <div className="grid gap-6 py-6">
      <div>
        {isConfirmed ? (
          <Badge variant="success">Reserva confirmada</Badge>
        ) : (
          <Badge variant="destructive">Pedido recusado</Badge>
        )}
        <h3 className="type-display mt-2">
          {isConfirmed ? "O horário já saiu da sua página" : "O horário voltou a ficar livre"}
        </h3>
        <p className="mt-1">
          {isConfirmed ? "Ninguém mais consegue pedir." : "Quem abrir a sua página já pode pedir."}
        </p>
      </div>
      <div>
        <p>Um toque abre esta mensagem no WhatsApp do cliente:</p>
        <p className="mt-2 rounded-lg bg-muted p-4 whitespace-pre-line">
          {bookingMessage({
            status: isConfirmed ? "confirmada" : "recusada",
            customerName: firstName(customerName),
            arenaName: DEMO_ARENA.name,
            courtName: courtName(DEMO_ARENA, courtId),
            startsAt,
            endsAt,
            url: "(link da reserva)",
          })}
        </p>
      </div>
      <Button size="lg" variant="outline" onClick={onRestart}>
        {isConfirmed ? "Ver a página sem esse horário" : "Testar de novo"}
      </Button>
    </div>
  );
}
