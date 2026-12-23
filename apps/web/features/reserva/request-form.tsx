import type { PublicArena } from "@racha/contracts";
import { checkPhone, formatCents } from "@racha/core";
import { ArrowLeft } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { formatMinutes, formatPhone } from "@/features/quadra/format";
import { api, isApiError, messageOf } from "@/lib/api";
import type { ApiError } from "@/lib/api";
import { BookingFacts } from "./booking-facts";
import {
  clearRequest,
  forgetCustomer,
  saveBooking,
  saveCustomer,
  savedCustomer,
  saveHandoff,
} from "./device";
import type { Customer, PendingRequest } from "./device";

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
  const { start, courtName } = request;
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
    <>
      <header className="-mx-2 flex min-h-14 items-center gap-1">
        <Button variant="ghost" size="icon" aria-label="Voltar aos horários" onClick={onBack}>
          <ArrowLeft className="size-5" />
        </Button>
        <h1 className="text-lg font-semibold">Confira e envie</h1>
      </header>
      <main className="flex-1 pt-1 pb-8">
        <p className="text-3xl font-semibold tracking-tight tabular-nums">
          {formatCents(start.priceCents)}
        </p>
        <div className="mt-2">
          <BookingFacts startsAt={start.startsAt} endsAt={start.endsAt} courtName={courtName}>
            <p className="break-words text-muted-foreground">{arena.name}</p>
          </BookingFacts>
        </div>

        <div className="mt-4 grid gap-2 rounded-lg bg-muted px-3 py-3 leading-snug">
          <p>
            <strong className="font-semibold">Só vale depois que a quadra confirmar.</strong>{" "}
            {answerTime(arena.holdMinutes, start.startsAt)} Nada é cobrado agora.
          </p>
          {arena.cancellationPolicy && <CancellationPolicy text={arena.cancellationPolicy} />}
        </div>

        <form ref={form} onSubmit={send} noValidate className="mt-5 grid gap-4">
          <Field data-invalid={!!problems.name}>
            <FieldLabel htmlFor="name">Seu nome</FieldLabel>
            <Input
              id="name"
              name="name"
              autoComplete="name"
              autoCapitalize="words"
              enterKeyHint="next"
              maxLength={60}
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
          {problems.form && <Alert variant="destructive">{problems.form}</Alert>}
          <Button type="submit" size="lg" className="w-full" loading={isLoading}>
            {isLoading ? "Enviando pedido…" : "Enviar pedido"}
          </Button>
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
              className="-mt-4 justify-self-start px-0"
              onClick={() => {
                forgetCustomer();
                onCustomerChange({ name: "", phone: "" });
                setSaved(false);
              }}
            >
              Apagar meus dados deste aparelho
            </Button>
          )}
        </form>
      </main>
    </>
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
        <strong className="font-semibold">Cancelamento:</strong> {text}
      </p>
      {!isOpen && (
        <Button variant="link" className="-mb-2 px-0" onClick={() => setOpen(true)}>
          Ler a regra inteira
        </Button>
      )}
    </div>
  );
}
