import type { BookingByLink } from "@racha/contracts";
import { cn } from "cn";
import { MessageCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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

/**
 * Na reserva confirmada: criar a lista de presença e mandar no grupo. O que sai daqui é
 * sempre o link da lista, que não dá acesso à reserva.
 */
export function Invite({
  booking,
  isMain,
  onCreated,
  onFailed,
}: {
  booking: BookingByLink;
  /** Falso enquanto pagar é o próximo passo da tela. */
  isMain: boolean;
  onCreated: (rachaToken: string) => void;
  /** A situação da reserva pode ter mudado: a tela confere. */
  onFailed: () => void;
}) {
  const { rachaToken } = booking;
  useEffect(() => {
    if (rachaToken) rememberList(rachaToken, booking);
  }, [rachaToken, booking]);
  return (
    <section className="grid gap-4 border-t pt-5">
      <div className="leading-snug">
        <h2 className="font-semibold">{rachaToken ? "Lista de presença" : "Chame o pessoal"}</h2>
        <p className="mt-1 text-muted-foreground">
          {rachaToken
            ? "Mande no grupo para cada um dizer se vai. Quem abre vê o jogo e os nomes, e não mexe na sua reserva. Para tirar nomes ou mudar as vagas, abra a lista neste aparelho."
            : "Crie uma lista de presença e mande no grupo. Cada um diz se vai, sem criar conta."}
        </p>
      </div>
      {rachaToken ? (
        <div className="grid gap-2">
          <a
            href={inviteUrl(booking, rachaToken)}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: isMain ? "whatsapp" : "outline", size: "lg" }))}
          >
            <MessageCircle /> Mandar a lista no grupo
          </a>
          <a
            href={`/r/${rachaToken}`}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
          >
            Abrir a lista
          </a>
        </div>
      ) : (
        <CreateList booking={booking} isMain={isMain} onCreated={onCreated} onFailed={onFailed} />
      )}
    </section>
  );
}

function CreateList({ booking, isMain, onCreated, onFailed }: Parameters<typeof Invite>[0]) {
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
    <>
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
      {failure && <Alert variant="destructive">{failure}</Alert>}
      <Button
        variant={isMain ? "default" : "outline"}
        size="lg"
        loading={isLoading}
        onClick={create}
      >
        {isLoading ? "Criando a lista…" : "Criar lista de presença"}
      </Button>
    </>
  );
}
