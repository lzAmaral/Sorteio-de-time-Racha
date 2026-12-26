import type { Booking } from "@racha/contracts";
import { bookingMessage, firstName, formatCents, formatDay, utcToLocal } from "@racha/core";
import { ArrowLeft, Check, CircleCheck, CircleX, Clock, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { DayTimeline } from "@/features/agenda/day-timeline";
import { capitalized, columnsOf, courtName, timeLeft, whenOf } from "@/features/agenda/model";
import { PendingList } from "@/features/agenda/pending-list";
import { floorHour } from "@/features/agenda/scale";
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
        className="flex min-h-13 items-center gap-2 bg-selected px-4 py-2 leading-tight text-selected-foreground outline-none"
      >
        <span className="rounded-sm bg-background px-1.5 py-0.5 text-sm font-semibold text-foreground">
          Exemplo
        </span>
        <span className="font-medium">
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
    <div className="grid grid-cols-1 gap-4 pt-4 pb-5">
      {request && (
        <p className="leading-snug">
          Rafael escolheu o horário, escreveu nome e celular e te avisou no WhatsApp. O pedido está na
          sua agenda. <strong className="font-semibold">Toque nele.</strong>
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
      <section aria-label="Agenda do dia" className="border-t pt-4">
        <h3 className="font-semibold">{capitalized(formatDay(date, today))}</h3>
        <DayTimeline
          columns={columnsOf(DEMO_ARENA, bookings, date)}
          from={date === today ? floorHour(now) : undefined}
          now={now}
          highlightId={request?.id}
          focusedId={null}
          onFocus={() => {}}
          onOpen={onOpen}
          onPick={() => setFreeTouched(true)}
        />
        {isFreeTouched && (
          <div ref={hint} className="scroll-mb-4 pt-2">
            <Alert>
              Na sua agenda, tocar em um horário livre anota a reserva de quem ligou ou passou no balcão.
            </Alert>
          </div>
        )}
      </section>
    </div>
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
  const { day, hours } = whenOf(DEMO_ARENA, booking, today);
  const isPending = booking.status === "solicitada";
  return (
    <div className="pt-1 pb-5">
      <div className="-ml-3 flex items-center gap-1">
        <Button variant="ghost" size="icon" aria-label="Voltar à agenda" onClick={onBack}>
          <ArrowLeft className="size-5" />
        </Button>
        <h3 className="text-xl leading-tight font-semibold tracking-tight">{booking.customerName}</h3>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        {isPending ? (
          <>
            <Badge variant="pending">
              <Clock /> Esperando você
            </Badge>
            <span className="text-pending tabular-nums">Vence em {timeLeft(booking.expiresAt!, now)}</span>
          </>
        ) : (
          <Badge variant="success">
            <Check /> Confirmada
          </Badge>
        )}
        {booking.origin === "fixo" && <Badge variant="neutral">Horário fixo</Badge>}
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-3">
        <p className="min-w-0 text-lg leading-snug font-medium tabular-nums">
          {capitalized(day)}, {hours}
        </p>
        <p className="shrink-0 text-xl font-semibold tabular-nums">{formatCents(booking.priceCents)}</p>
      </div>
      <p className="text-muted-foreground">{courtName(DEMO_ARENA, booking.courtId)}</p>

      {isPending && (
        <div className="mt-5 grid gap-2 border-t pt-4">
          <p className="flex gap-2 leading-snug">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-4.5 shrink-0" />
            <span>
              <strong className="font-semibold">Confira no extrato do banco</strong>, não no comprovante.
              Comprovante falso é golpe comum.
            </span>
          </p>
          <Button size="lg" onClick={() => onAnswer("confirmada", true)}>
            O Pix caiu, confirmar
          </Button>
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <Button size="lg" variant="destructive" onClick={() => onAnswer("recusada")}>
              Recusar
            </Button>
            <Button size="lg" variant="outline" onClick={() => onAnswer("confirmada")}>
              Confirmar sem Pix
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** O que a resposta muda para os dois lados, e o caminho para montar a página de verdade. */
function Done({ booking, onRestart }: { booking: Booking; onRestart: () => void }) {
  const { status, customerName, courtId, startsAt, endsAt } = booking;
  const isConfirmed = status === "confirmada";
  const Icon = isConfirmed ? CircleCheck : CircleX;
  return (
    <div className="grid gap-5 pt-5 pb-5">
      <div className="flex gap-3">
        <Icon
          aria-hidden="true"
          className={`mt-0.5 size-6 shrink-0 ${isConfirmed ? "text-success" : "text-destructive"}`}
        />
        <div className="leading-snug">
          <h3 className="text-xl leading-tight font-semibold tracking-tight">
            {isConfirmed ? "Reserva confirmada" : "Pedido recusado"}
          </h3>
          <p className="mt-1">
            {isConfirmed
              ? "O horário já saiu da sua página. Ninguém mais consegue pedir."
              : "O horário voltou a ficar livre na sua página."}
          </p>
        </div>
      </div>
      <div>
        <p className="text-muted-foreground">Um toque abre esta mensagem no WhatsApp do cliente:</p>
        <p className="mt-2 rounded-lg bg-muted px-3 py-3 leading-snug whitespace-pre-line">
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
      <div className="grid gap-2">
        <a href="/painel" className={buttonVariants({ size: "lg" })}>
          Montar minha página
        </a>
        <Button size="lg" variant="outline" onClick={onRestart}>
          {isConfirmed ? "Ver a página sem esse horário" : "Testar de novo"}
        </Button>
      </div>
    </div>
  );
}
