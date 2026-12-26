import type { PublicArena } from "@racha/contracts";
import { checkPhone, formatCents, formatTimeRange } from "@racha/core";
import { useLayoutEffect, useRef, useState } from "react";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { BackLink } from "@/components/ui/back-link";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { formatMinutes, formatPhone } from "@/features/quadra/format";
import { api, isApiError, messageOf } from "@/lib/api";
import type { ApiError } from "@/lib/api";
import { DawnNote } from "./dawn-note";
import {
  clearRequest,
  forgetCustomer,
  saveBooking,
  saveCustomer,
  savedCustomer,
  saveHandoff,
} from "./device";
import type { Customer, PendingRequest } from "./device";
import { fullDayLabel } from "./labels";

/** Recusas que não mudam tentando de novo: é preciso escolher outra coisa. */
const FINAL = [
  "slot_taken",
  "slot_unavailable",
  "bookings_paused",
  "request_id_reused",
  "not_found",
] as const;

type Problems = Partial<Record<keyof Customer | "form", string>>;

/**
 * Conferir e enviar. É uma tela, e não uma folha: com o teclado aberto, sobra pouco espaço, e
 * a página comum rola sozinha até o campo em qualquer celular. Também abre sem baixar nada.
 */
export function RequestForm({
  arena,
  request,
  customer,
  onCustomerChange,
  onBack,
  onRefused,
}: {
  arena: PublicArena;
  request: PendingRequest;
  /** Fica na tela de fora, para voltar aos horários sem perder o que foi digitado. */
  customer: Customer;
  onCustomerChange: (customer: Customer) => void;
  onBack: () => void;
  onRefused: (error: ApiError) => void;
}) {
  const { start } = request;
  const form = useRef<HTMLFormElement>(null);
  const isSending = useRef(false);
  const [isLoading, setLoading] = useState(false);
  const [problems, setProblems] = useState<Problems>({});
  const [isSaved, setSaved] = useState(() => savedCustomer() !== null);

  // Com chaves: navegador novo devolve uma Promise aqui, e o React a chamaria ao sair da tela.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  function change(changes: Partial<Customer>) {
    onCustomerChange({ ...customer, ...changes });
    const [field] = Object.keys(changes) as (keyof Customer)[];
    setProblems((current) => ({ ...current, [field!]: undefined, form: undefined }));
  }

  function show(problems: Problems) {
    setProblems(problems);
    const [first] = Object.keys(problems);
    if (first && first !== "form") form.current?.querySelector<HTMLElement>(`#${first}`)?.focus();
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    // Toque duplo: o segundo chega antes de o botão travar.
    if (isSending.current) return;
    const name = customer.name.trim();
    const phone = checkPhone(customer.phone);
    if (!name || !phone.ok) {
      return show({
        ...(!name && { name: "Escreva seu nome" }),
        ...(!phone.ok && { phone: phone.message }),
      });
    }

    isSending.current = true;
    setLoading(true);
    setProblems({});
    saveCustomer({ name, phone: customer.phone });
    try {
      const booking = await api("POST /api/public/arenas/:slug/bookings", {
        params: { slug: arena.slug },
        body: {
          requestId: request.requestId,
          courtId: request.courtId,
          startsAt: start.startsAt,
          durationMinutes: request.durationMinutes,
          customerName: name,
          customerPhone: phone.phone,
        },
      });
      saveBooking(booking);
      saveHandoff({ booking, expectedPriceCents: start.priceCents });
      clearRequest();
      // No lugar desta tela: voltar leva aos horários, e não a um pedido já enviado. O botão
      // segue travado até a página trocar.
      window.location.replace(`/reserva/${booking.token}`);
    } catch (error) {
      isSending.current = false;
      setLoading(false);
      if (isApiError(error, ...FINAL)) return onRefused(error);
      if (isApiError(error, "invalid_input") && error.field === "customerName") {
        return show({ name: error.message });
      }
      if (isApiError(error, "invalid_input") && error.field === "customerPhone") {
        return show({ phone: error.message });
      }
      show({
        form: isApiError(error, "offline", "timeout")
          ? `${messageOf(error)} O pedido não sai repetido.`
          : messageOf(error),
      });
    }
  }

  return (
    <main className="flex flex-1 flex-col">
      <h1 className="sr-only">Confira e envie</h1>
      <BackLink onClick={onBack}>Voltar aos horários</BackLink>
      <ChosenSlot request={request} arenaName={arena.name} />
      <Alert
        variant="pending"
        title="Só vale depois que a quadra confirmar"
        className="mt-3 text-pending"
      >
        {answerTime(arena.holdMinutes, start.startsAt)} Nada é cobrado agora.
      </Alert>

      <form ref={form} onSubmit={send} noValidate className="mt-6 flex flex-1 flex-col gap-6">
        <Field data-invalid={!!problems.name}>
          <FieldLabel htmlFor="name">Seu nome</FieldLabel>
          <Input
            id="name"
            name="name"
            autoComplete="name"
            autoCapitalize="words"
            enterKeyHint="next"
            maxLength={60}
            className={CLEAR_OF_BARS}
            value={customer.name}
            onChange={(event) => change({ name: event.target.value })}
            aria-invalid={!!problems.name}
            aria-describedby="name-error"
          />
          <FieldError id="name-error">{problems.name}</FieldError>
        </Field>
        <Field data-invalid={!!problems.phone}>
          <FieldLabel htmlFor="phone">Celular com DDD</FieldLabel>
          <Input
            id="phone"
            name="tel"
            type="tel"
            autoComplete="tel"
            enterKeyHint="send"
            maxLength={30}
            className={CLEAR_OF_BARS}
            value={customer.phone}
            onChange={(event) => change({ phone: event.target.value })}
            onBlur={(event) => {
              const checked = checkPhone(event.target.value);
              if (checked.ok) onCustomerChange({ ...customer, phone: formatPhone(checked.phone) });
            }}
            aria-invalid={!!problems.phone}
            aria-describedby="phone-error"
          />
          <FieldError id="phone-error">{problems.phone}</FieldError>
        </Field>
        <div className="grid gap-3 text-muted-foreground">
          {arena.cancellationPolicy && <CancellationPolicy text={arena.cancellationPolicy} />}
          <FieldDescription>
            Seu nome e telefone vão para a quadra, e este aparelho guarda os dois para a próxima vez.
            Ao enviar, você aceita os{" "}
            <a href="/termos" target="_blank" rel="noopener">
              termos de uso
            </a>{" "}
            e a{" "}
            <a href="/privacidade" target="_blank" rel="noopener">
              privacidade
            </a>
            .
          </FieldDescription>
          {isSaved && (
            <Button
              variant="link"
              className="justify-self-start"
              onClick={() => {
                forgetCustomer();
                onCustomerChange({ name: "", phone: "" });
                setSaved(false);
              }}
            >
              Apagar meus dados deste aparelho
            </Button>
          )}
        </div>
        <ActionBar className="flex-wrap">
          {problems.form && (
            <Alert variant="destructive" title="Não deu para enviar o pedido">
              {problems.form}
            </Alert>
          )}
          <Button type="submit" size="lg" className="flex-1" loading={isLoading}>
            {isLoading ? "Enviando pedido…" : "Enviar pedido"}
          </Button>
        </ActionBar>
      </form>
    </main>
  );
}

/** Ao focar um campo, o navegador rola até ele: assim ele não para atrás do horário nem do botão. */
const CLEAR_OF_BARS = "scroll-mt-52 scroll-mb-28";

/**
 * O horário e o valor, que ficam no alto enquanto a pessoa preenche. Em tela baixa, como a do
 * celular deitado, o bloco rola com o resto para sobrar lugar para os campos.
 */
function ChosenSlot({ request, arenaName }: { request: PendingRequest; arenaName: string }) {
  const { start, courtName } = request;
  return (
    <div className="top-0 z-10 -mx-4 bg-background px-4 py-3 [@media(min-height:30rem)]:sticky">
      <section
        aria-label="Horário escolhido"
        className="rounded-lg bg-selected p-4 text-selected-foreground"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <p className="type-display">{formatTimeRange(start)}</p>
          <p className="type-title">{formatCents(start.priceCents)}</p>
        </div>
        <p className="mt-1">{fullDayLabel(start.startsAt)}</p>
        <DawnNote startsAt={start.startsAt} />
        <p className="line-clamp-2 break-words">
          {courtName} · {arenaName}
        </p>
      </section>
    </div>
  );
}

/** O prazo do pedido termina, no mais tardar, quando o jogo começa. */
function answerTime(holdMinutes: number, startsAt: number): string {
  return Date.now() + holdMinutes * 60_000 < startsAt
    ? `Ela tem ${formatMinutes(holdMinutes)} para responder.`
    : "Ela tem até a hora do jogo para responder.";
}

/** Passa disto e a regra empurra os campos para fora da tela. */
const LONG_POLICY = 160;

export function CancellationPolicy({ text }: { text: string }) {
  const [isOpen, setOpen] = useState(text.length <= LONG_POLICY && text.split("\n").length <= 3);
  return (
    <div>
      <p className={`break-words whitespace-pre-line ${isOpen ? "" : "line-clamp-3"}`}>
        <strong>Cancelamento:</strong> {text}
      </p>
      {!isOpen && (
        <Button variant="link" className="mt-0" onClick={() => setOpen(true)}>
          Ler a regra inteira
        </Button>
      )}
    </div>
  );
}
