import type { Racha } from "@racha/contracts";
import { isSameName } from "@racha/core";
import { cn } from "cn";
import { CheckIcon, ClockIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { api, isApiError, messageOf } from "@/lib/api";
import { Checkbox } from "./checkbox";
import {
  canRemember,
  dropReply,
  finishReply,
  pendingReply,
  savedPlayer,
  startReply,
} from "./device";
import type { Answer } from "./device";

/**
 * A resposta de quem abriu: o formulário ou, depois de responder, em que pé ela está. Os botões
 * vêm logo depois no código, para o teclado e o leitor de tela, e ficam presos embaixo na tela.
 */
export function Reply({
  racha,
  answer,
  wasRemoved,
  isMain,
  onChange,
  onReload,
}: {
  racha: Racha;
  answer: Answer | null;
  /** Confirmou, e quem organiza tirou. */
  wasRemoved: boolean;
  /** Se responder é o próximo passo da tela. Falso enquanto quem organiza não chamou ninguém. */
  isMain: boolean;
  onChange: (racha: Racha) => void;
  /** A situação do jogo pode ter mudado: a tela confere. */
  onReload: () => void;
}) {
  const [isEditing, setEditing] = useState(false);
  /** Só leva o foco para a resposta na saída do formulário, e não ao abrir a página. */
  const [hasLeftForm, setLeftForm] = useState(false);

  function leaveForm() {
    setLeftForm(true);
    setEditing(false);
  }

  if (answer && !isEditing) {
    return (
      <AnswerCard
        answer={answer}
        maxPlayers={racha.maxPlayers}
        hasFocus={hasLeftForm}
        onEdit={() => setEditing(true)}
      />
    );
  }
  return (
    <ReplyForm
      racha={racha}
      answer={answer}
      wasRemoved={wasRemoved}
      isMain={isMain}
      onReplied={(racha) => {
        onChange(racha);
        leaveForm();
      }}
      onBack={leaveForm}
      onReload={onReload}
    />
  );
}

function AnswerCard({
  answer: { going, place },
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
  const { Icon, className, title, text } = !going
    ? {
        Icon: XIcon,
        className: "border-transparent bg-muted",
        title: "Você não vai",
        text: "Se mudar de ideia, é só trocar a resposta.",
      }
    : line > 0
      ? {
          Icon: ClockIcon,
          className: "border-dashed border-pending bg-pending-bg text-pending",
          title: `Você está na fila, em ${line}º`,
          text: `Se alguém sair, ${line === 1 ? "a vaga passa para você" : "quem está na frente entra primeiro"}. Confira aqui antes do jogo.`,
        }
      : {
          Icon: CheckIcon,
          className: "border-success bg-success-bg text-success",
          title: "Presença confirmada",
          text: "Se não puder mais ir, troque a resposta.",
        };
  return (
    <>
      <section aria-label="Sua resposta" role="status" className={cn("rounded-lg border p-4", className)}>
        <h2
          ref={heading}
          tabIndex={-1}
          className="flex items-center gap-2 font-semibold outline-none"
        >
          <Icon aria-hidden="true" className="size-5 shrink-0" />
          {title}
        </h2>
        <p className="mt-1">{text}</p>
      </section>
      <ActionBar className="order-last">
        <Button variant="outline" size="lg" className="flex-1" onClick={onEdit}>
          Trocar resposta
        </Button>
      </ActionBar>
    </>
  );
}

/** Liga os botões de baixo ao formulário, que fica em outro lugar da tela. */
const FORM_ID = "resposta";

function ReplyForm({
  racha,
  answer,
  wasRemoved,
  isMain,
  onReplied,
  onBack,
  onReload,
}: {
  racha: Racha;
  /** O que a pessoa já respondeu, quando está trocando. */
  answer: Answer | null;
  wasRemoved: boolean;
  isMain: boolean;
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
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [isChanging] = useState(answer !== null);

  // "Trocar resposta" fica preso embaixo: quem toca no meio da lista precisa ver o formulário.
  useEffect(() => {
    if (!isChanging) return;
    form.current?.focus({ preventScroll: true });
    form.current?.scrollIntoView({ block: "nearest" });
  }, [isChanging]);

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
    <>
      <form
        ref={form}
        id={FORM_ID}
        tabIndex={-1}
        noValidate
        aria-label={answer ? "Trocar resposta" : "Você vai?"}
        className="grid scroll-mt-4 grid-cols-1 gap-4 outline-none"
        onSubmit={(event) => {
          event.preventDefault();
          void send(true);
        }}
      >
        {isFull && !isGoing && (
          <Alert title="A lista está cheia">
            Confirmando agora, você fica em {racha.waitlist.length + 1}º na fila e joga se alguém
            sair.
          </Alert>
        )}
        {unsent && !failure && (
          <Alert title="Sua última resposta pode não ter chegado">
            Mande de novo: ela não sai repetida.
          </Alert>
        )}
        {wasRemoved && !unsent && !failure && (
          <Alert title="Quem organiza tirou seu nome da lista">
            Se você ainda vai, confirme de novo.
          </Alert>
        )}
        <Field data-invalid={!!nameProblem}>
          <FieldLabel htmlFor="name">Seu nome</FieldLabel>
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
          <FieldError id="name-error">{nameProblem}</FieldError>
        </Field>
        <label className="-my-2 flex h-11 w-fit cursor-pointer items-center gap-3 pr-4 select-none">
          <Checkbox
            checked={player.goalkeeper}
            onChange={(event) => setPlayer({ ...player, goalkeeper: event.target.checked })}
          />
          Sou goleiro
        </label>
        {isGoing && (
          <p className="text-muted-foreground">Quem sai e volta depois vai para o fim da lista.</p>
        )}
        {!isRemembered && (
          <p className="text-muted-foreground">
            Este navegador não guarda sua resposta: depois de fechar a página, não dá para trocar.
            Para poder trocar, abra o link em outro navegador.
          </p>
        )}
        {answer && (
          <Button
            variant="link"
            className="justify-self-start"
            disabled={sending !== null}
            onClick={onBack}
          >
            Deixar como está
          </Button>
        )}
      </form>
      <ActionBar className="order-last flex-wrap">
        {failure && (
          <Alert variant="destructive" title="Não deu para enviar a resposta">
            {failure}
          </Alert>
        )}
        <Button
          variant="outline"
          size="lg"
          className="flex-2 px-2 aria-busy:pl-7"
          loading={sending === "no"}
          disabled={sending === "yes"}
          onClick={() => void send(false)}
        >
          {sending === "no" ? "Enviando…" : isGoing ? "Não vou mais" : "Não vou"}
        </Button>
        <Button
          type="submit"
          form={FORM_ID}
          variant={isMain ? "default" : "outline"}
          size="lg"
          className="flex-3 px-2"
          loading={sending === "yes"}
          disabled={sending === "no"}
        >
          {sending === "yes" ? "Enviando…" : isGoing ? "Salvar" : isFull ? "Entrar na fila" : "Vou"}
        </Button>
      </ActionBar>
    </>
  );
}
