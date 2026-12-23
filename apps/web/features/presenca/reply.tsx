import type { Racha } from "@racha/contracts";
import { isSameName } from "@racha/core";
import { Check, Clock, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Option } from "@/components/ui/option";
import { api, isApiError, messageOf } from "@/lib/api";
import {
  canRemember,
  dropReply,
  finishReply,
  pendingReply,
  savedPlayer,
  startReply,
} from "./device";
import type { Answer } from "./device";

/** A resposta de quem abriu: o formulário ou, depois de responder, em que pé ela está. */
export function Reply({
  racha,
  answer,
  wasRemoved,
  onChange,
  onReload,
}: {
  racha: Racha;
  answer: Answer | null;
  /** Confirmou, e quem organiza tirou. */
  wasRemoved: boolean;
  onChange: (racha: Racha) => void;
  /** A situação do jogo pode ter mudado: a tela confere. */
  onReload: () => void;
}) {
  const [isEditing, setEditing] = useState(false);
  /** Só leva o foco para a resposta quando ela muda aqui, e não ao abrir a página. */
  const [hasReplied, setReplied] = useState(false);

  if (answer && !isEditing) {
    return (
      <AnswerCard
        answer={answer}
        maxPlayers={racha.maxPlayers}
        hasFocus={hasReplied}
        onEdit={() => setEditing(true)}
      />
    );
  }
  return (
    <ReplyForm
      racha={racha}
      answer={answer}
      wasRemoved={wasRemoved}
      onReplied={(racha) => {
        onChange(racha);
        setReplied(true);
        setEditing(false);
      }}
      onBack={() => setEditing(false)}
      onReload={onReload}
    />
  );
}

function AnswerCard({
  answer: { name, goalkeeper, going, place },
  maxPlayers,
  hasFocus,
  onEdit,
}: {
  answer: Answer;
  maxPlayers: number;
  hasFocus: boolean;
  onEdit: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!hasFocus) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.parentElement?.scrollIntoView({ block: "nearest" });
  }, [hasFocus]);

  const line = (place ?? 0) + 1 - maxPlayers;
  const { icon: Icon, className, title, text } = !going
    ? {
        icon: X as LucideIcon,
        className: "bg-muted text-foreground",
        title: "Você não vai",
        text: "Se mudar de ideia, é só trocar a resposta.",
      }
    : line > 0
      ? {
          icon: Clock,
          className: "bg-pending-bg text-pending",
          title: `Você está na fila, em ${line}º`,
          text: "Se alguém sair, a vaga passa para você. Confira aqui antes do jogo.",
        }
      : {
          icon: Check,
          className: "bg-success-bg text-success",
          title: "Presença confirmada",
          text: "Se não puder mais ir, troque a resposta.",
        };
  return (
    <section aria-label="Sua resposta" className="grid grid-cols-1 gap-3">
      <div role="status" className={`flex gap-3 rounded-lg px-4 py-4 ${className}`}>
        <Icon aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
        <div className="min-w-0 leading-snug">
          <h2 ref={heading} tabIndex={-1} className="text-xl leading-tight font-semibold outline-none">
            {title}
          </h2>
          {going && (
            <p className="mt-1 font-medium wrap-anywhere">
              {name}
              {goalkeeper && ", goleiro"}
            </p>
          )}
          <p className="mt-1">{text}</p>
        </div>
      </div>
      <Button variant="outline" onClick={onEdit}>
        Trocar resposta
      </Button>
    </section>
  );
}

function ReplyForm({
  racha,
  answer,
  wasRemoved,
  onReplied,
  onBack,
  onReload,
}: {
  racha: Racha;
  /** O que a pessoa já respondeu, quando está trocando. */
  answer: Answer | null;
  wasRemoved: boolean;
  onReplied: (racha: Racha) => void;
  onBack: () => void;
  onReload: () => void;
}) {
  const [unsent] = useState(() => (answer ? null : pendingReply(racha.token)));
  const [player, setPlayer] = useState(() => {
    const { name, goalkeeper } = answer ?? unsent ?? savedPlayer();
    return { name, goalkeeper };
  });
  /** A resposta que está indo. */
  const [sending, setSending] = useState<"yes" | "no" | null>(null);
  const isSending = useRef(false);
  const [nameProblem, setNameProblem] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [isRemembered] = useState(canRemember);
  const input = useRef<HTMLInputElement>(null);

  const isFull = racha.confirmed.length >= racha.maxPlayers;
  const isGoing = answer?.going ?? false;

  function refuseName(message: string) {
    setNameProblem(message);
    input.current?.focus();
  }

  async function send(going: boolean) {
    // Toque duplo: o segundo chega antes de o botão travar.
    if (isSending.current) return;
    const name = player.name.trim().replace(/\s+/g, " ");
    if (!name) return refuseName("Escreva seu nome");
    // Quem corrige o próprio nome, ou repete um envio que pode ter chegado, não é outra pessoa.
    const pending = pendingReply(racha.token);
    const isRetry = !!pending && isSameName(pending.name, name);
    const namesake = [...racha.confirmed, ...racha.waitlist].find(
      (other) => other.id !== answer?.id && isSameName(other.name, name),
    );
    if (namesake && !isRetry) {
      return refuseName(
        `Já tem ${namesake.name} na lista. Não é você? Escreva o sobrenome também. É você? Troque a resposta no aparelho em que confirmou.`,
      );
    }

    isSending.current = true;
    setSending(going ? "yes" : "no");
    setNameProblem(undefined);
    setFailure(undefined);
    try {
      const receipt = await api("PUT /api/public/rachas/:token/attendance", {
        params: { token: racha.token },
        body: startReply(racha, { name, goalkeeper: player.goalkeeper, going }),
      });
      finishReply(receipt);
      onReplied(receipt.racha);
    } catch (error) {
      isSending.current = false;
      setSending(null);
      if (isApiError(error, "offline", "timeout")) {
        return setFailure(`${messageOf(error)} Sua resposta não sai repetida.`);
      }
      if (!isApiError(error, "unexpected", "internal_error")) dropReply(racha);
      if (isApiError(error, "invalid_input") && error.field === "name") {
        return refuseName(error.message);
      }
      setFailure(
        isApiError(error, "limit_reached")
          ? `${error.message} Fale com quem organiza o jogo.`
          : messageOf(error),
      );
      if (isApiError(error, "invalid_transition", "not_found")) onReload();
    }
  }

  return (
    <form
      noValidate
      aria-label={answer ? "Trocar resposta" : "Você vai?"}
      className="grid grid-cols-1 gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void send(true);
      }}
    >
      {isFull && !isGoing && (
        <p className="leading-snug">
          <strong className="font-semibold">A lista está cheia.</strong> Confirmando agora, você
          fica em {racha.waitlist.length + 1}º na fila e joga se alguém sair.
        </p>
      )}
      {unsent && !failure && (
        <Alert>Sua última resposta pode não ter chegado. Mande de novo: ela não sai repetida.</Alert>
      )}
      {wasRemoved && !unsent && !failure && (
        <Alert>Quem organiza tirou seu nome da lista. Se você ainda vai, confirme de novo.</Alert>
      )}
      <Field data-invalid={!!nameProblem}>
        <FieldLabel htmlFor="name">Seu nome</FieldLabel>
        <div className="flex gap-2">
          <Input
            ref={input}
            id="name"
            name="name"
            autoComplete="given-name"
            autoCapitalize="words"
            enterKeyHint="send"
            maxLength={40}
            value={player.name}
            onChange={(event) => {
              setPlayer({ ...player, name: event.target.value });
              setNameProblem(undefined);
            }}
            aria-invalid={!!nameProblem}
            aria-describedby="name-error"
          />
          <Option
            multiple
            // O campo com erro fica vermelho; esta escolha não é o erro.
            className="text-foreground"
            checked={player.goalkeeper}
            onChange={(event) => setPlayer({ ...player, goalkeeper: event.target.checked })}
          >
            Sou goleiro
          </Option>
        </div>
        <FieldError id="name-error">{nameProblem}</FieldError>
      </Field>
      {failure && <Alert variant="destructive">{failure}</Alert>}
      <div className="grid grid-cols-[3fr_2fr] gap-2">
        <Button type="submit" size="lg" loading={sending === "yes"} disabled={sending === "no"}>
          {sending === "yes" ? "Enviando…" : isGoing ? "Salvar" : isFull ? "Entrar na fila" : "Vou"}
        </Button>
        <Button
          variant="outline"
          size="lg"
          className="px-2"
          loading={sending === "no"}
          disabled={sending === "yes"}
          onClick={() => void send(false)}
        >
          {sending === "no" ? "Enviando…" : isGoing ? "Não vou mais" : "Não vou"}
        </Button>
      </div>
      {isGoing && (
        <p className="text-sm text-muted-foreground">
          Quem sai e volta depois vai para o fim da lista.
        </p>
      )}
      {answer && (
        <Button variant="ghost" disabled={sending !== null} onClick={onBack}>
          Deixar como está
        </Button>
      )}
      {!isRemembered && (
        <p className="text-sm text-muted-foreground">
          Este navegador não guarda sua resposta: depois de fechar a página, não dá para trocar. Para
          poder trocar, abra o link em outro navegador.
        </p>
      )}
    </form>
  );
}
