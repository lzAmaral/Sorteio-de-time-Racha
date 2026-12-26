import type { BookingByLink } from "@racha/contracts";
import { cn } from "cn";
import { useEffect, useRef, useState } from "react";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { api, isApiError, messageOf } from "@/lib/api";
import { MaxPlayersSelect } from "./max-players";
import { inviteUrl } from "./messages";
import { rememberList } from "./organizer";

/** Dois times de sete, o jogo de society. */
const DEFAULT_PLAYERS = 14;

/** Quantos foram na última lista criada aqui: o grupo costuma ser o mesmo toda semana. */
const LAST_KEY = "racha:vagas";

function lastMaxPlayers(): number {
  try {
    return Number(localStorage.getItem(LAST_KEY)) || DEFAULT_PLAYERS;
  } catch {
    return DEFAULT_PLAYERS;
  }
}

function saveMaxPlayers(maxPlayers: number): void {
  try {
    localStorage.setItem(LAST_KEY, String(maxPlayers));
  } catch {
    // Na próxima vez, começa do padrão.
  }
}

interface InviteProps {
  booking: BookingByLink;
  /** Se é o próximo passo da tela. Falso enquanto falta pagar. */
  isMain: boolean;
  onCreated: (rachaToken: string) => void;
  /** A situação da reserva pode ter mudado: a tela confere. */
  onFailed: () => void;
}

/**
 * Na reserva confirmada: criar a lista de presença e mandar no grupo. O que sai daqui é
 * sempre o link da lista, que não dá acesso à reserva.
 */
export function Invite(props: InviteProps) {
  const { booking, isMain } = props;
  const { rachaToken } = booking;
  useEffect(() => {
    if (rachaToken) rememberList(rachaToken, booking);
  }, [rachaToken, booking]);
  if (!rachaToken) return <CreateList {...props} />;
  return (
    <InviteStep
      isMain={isMain}
      title="Lista de presença"
      text="Mande no grupo para cada um dizer se vai. Quem abre vê o jogo e os nomes, e não mexe na sua reserva. Para tirar nomes ou mudar as vagas, abra a lista neste aparelho."
      action={
        <a
          href={inviteUrl(booking, rachaToken)}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            buttonVariants({ variant: isMain ? "default" : "outline", size: "lg" }),
            "flex-1",
          )}
        >
          Mandar a lista no grupo
        </a>
      }
    >
      <a
        href={`/r/${rachaToken}`}
        className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
      >
        Abrir a lista
      </a>
    </InviteStep>
  );
}

function CreateList({ booking, isMain, onCreated, onFailed }: InviteProps) {
  const [maxPlayers, setMaxPlayers] = useState(lastMaxPlayers);
  const isSending = useRef(false);
  const [isLoading, setLoading] = useState(false);
  const [failure, setFailure] = useState<string>();

  async function create() {
    // Toque duplo: o segundo chega antes de o botão travar.
    if (isSending.current) return;
    isSending.current = true;
    setLoading(true);
    setFailure(undefined);
    try {
      const { token } = await api("POST /api/public/bookings/:token/racha", {
        params: { token: booking.token },
        body: { maxPlayers },
      });
      saveMaxPlayers(maxPlayers);
      onCreated(token);
    } catch (error) {
      isSending.current = false;
      setLoading(false);
      setFailure(
        isApiError(error, "offline", "timeout")
          ? `${messageOf(error)} A lista não sai repetida.`
          : messageOf(error),
      );
      if (isApiError(error, "invalid_transition")) onFailed();
    }
  }

  return (
    <InviteStep
      isMain={isMain}
      title="Chame o pessoal"
      text="Crie a lista de presença e mande no grupo. Cada um diz se vai, sem criar conta."
      action={
        <>
          {failure && (
            <Alert variant="destructive" title="Não deu para criar a lista">
              {failure}
            </Alert>
          )}
          <Button
            variant={isMain ? "default" : "outline"}
            size="lg"
            className="flex-1"
            loading={isLoading}
            onClick={create}
          >
            {isLoading ? "Criando a lista…" : "Criar lista de presença"}
          </Button>
        </>
      }
    >
      <Field>
        <FieldLabel htmlFor="max-players">Quantos jogam</FieldLabel>
        <MaxPlayersSelect
          id="max-players"
          aria-describedby="max-players-help"
          value={maxPlayers}
          onChange={setMaxPlayers}
        />
        <FieldDescription id="max-players-help">
          Depois desse número, quem confirmar entra na fila de espera. Você pode mudar quando
          quiser.
        </FieldDescription>
      </Field>
    </InviteStep>
  );
}

/** A ação fica presa embaixo quando é o próximo passo da tela; senão, no lugar dela. */
function InviteStep({
  isMain,
  title,
  text,
  action,
  children,
}: {
  isMain: boolean;
  title: string;
  text: string;
  action: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <section className="grid gap-3">
        <div>
          <h2 className="type-title">{title}</h2>
          <p className="mt-1 text-muted-foreground">{text}</p>
        </div>
        {children}
        {!isMain && action}
      </section>
      {isMain && <ActionBar className="order-last flex-wrap">{action}</ActionBar>}
    </>
  );
}
