"use client";

import { formatCents } from "@racha/core";
import { cn } from "cn";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { SlotRow } from "@/components/ui/slot-row";
import { messageOf } from "@/lib/api";
import { isInAppBrowser, signInWithGoogle, takeSignInError } from "./session";

/** O botão principal em cima do azul: branco, com o anel de foco também branco. */
const ON_COURT =
  "border-transparent text-foreground focus-visible:ring-primary-foreground focus-visible:ring-offset-primary";

/** Entrada do painel, mostrada na própria tela que a pessoa tentou abrir. */
export function SignIn({ problem }: { problem?: string }) {
  const [error, setError] = useState(problem);
  const [notice, setNotice] = useState<string>();
  // Esta tela só aparece depois da resposta da API: o aparelho já é conhecido.
  const [inApp] = useState(isInAppBrowser);

  useEffect(() => {
    const returned = takeSignInError();
    if (returned?.isFailure) setError(returned.message);
    else if (returned) setNotice(returned.message);
  }, []);

  const alert = (error ?? notice) && (
    <Alert
      variant={error ? "destructive" : "default"}
      title="Você ainda não entrou"
      className="text-foreground"
    >
      {error ?? notice}
    </Alert>
  );

  return (
    <main className="-mx-4 flex flex-1 flex-col gap-6 bg-primary px-4 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-primary-foreground">
      <p className="font-semibold">VaiTerRacha para quadras</p>
      {inApp ? (
        <OpenInBrowser alert={alert} onError={setError} />
      ) : (
        <>
          <Sample />
          <div>
            <h1 className="type-hero text-balance">Sua quadra alugada pelo celular</h1>
            <p className="mt-3">O cliente escolhe o horário no seu link e você só confirma.</p>
          </div>
          {alert}
          <div className="grid gap-3">
            <GoogleButton variant="outline" className={ON_COURT} onError={setError} />
            <p className="text-center text-balance">
              Montar a página é grátis. Você só paga para publicar.
            </p>
          </div>
        </>
      )}
    </main>
  );
}

/** Um pedaço da agenda: mostra o que é, antes de explicar. Em tela baixa, dá lugar ao botão. */
const Sample = () => (
  <div aria-hidden="true" className="my-auto grid gap-1 text-foreground [@media(height<42rem)]:hidden">
    <SlotRow
      variant="booked"
      time="18h"
      label="Pelada do Tonho"
      aside="Pago"
      className="border-transparent"
    />
    <SlotRow
      variant="booked"
      time="19h"
      label="Marcos Vinícius"
      aside="Pediu agora"
      className="border-selected bg-selected text-selected-foreground"
    />
    <SlotRow variant="free" time="20h30" label="Livre" aside={formatCents(14_000, { short: true })} />
  </div>
);

/** O Google recusa o login dentro de outro aplicativo, e a tela de erro dele não ajuda. */
function OpenInBrowser({
  alert,
  onError,
}: {
  alert: React.ReactNode;
  onError: (message?: string) => void;
}) {
  return (
    <>
      <div>
        <h1 className="type-display text-balance">Abra no navegador para entrar</h1>
        <p className="mt-2">
          O Google não deixa entrar por dentro do WhatsApp ou do Instagram. Copie o link e cole no
          Chrome ou no Safari.
        </p>
      </div>
      {alert}
      {/* A cor do texto vale para o link que aparece quando o aplicativo não deixa copiar. */}
      <div className="grid gap-2 text-foreground">
        <CopyButton size="lg" variant="outline" className={ON_COURT} text={window.location.href}>
          Copiar link
        </CopyButton>
        <GoogleButton
          variant="court"
          className="border-primary-foreground"
          onError={onError}
          label="Tentar entrar por aqui"
        />
      </div>
    </>
  );
}

export function GoogleButton({
  onError,
  label = "Entrar com Google",
  variant = "default",
  className,
}: {
  onError: (message?: string) => void;
  label?: string;
  variant?: "default" | "outline" | "court";
  className?: string;
}) {
  const [opening, setOpening] = useState(false);

  // Voltar do Google pelo botão do celular traz a tela como estava, com o botão travado.
  useEffect(() => {
    const release = () => setOpening(false);
    window.addEventListener("pageshow", release);
    return () => window.removeEventListener("pageshow", release);
  }, []);

  async function enter() {
    setOpening(true);
    onError(undefined);
    try {
      await signInWithGoogle();
    } catch (error) {
      onError(messageOf(error));
      setOpening(false);
    }
  }

  return (
    <Button
      size="lg"
      variant={variant}
      className={cn("w-full", className)}
      loading={opening}
      onClick={enter}
    >
      {variant !== "court" && <GoogleMark />}
      {opening ? "Abrindo o Google…" : label}
    </Button>
  );
}

/** Símbolo do Google, nas cores e no fundo branco que a marca dele exige. */
function GoogleMark() {
  return (
    <span className="grid size-6 place-items-center rounded-full bg-background">
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
        <path
          fill="#4285F4"
          d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"
        />
        <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1z" />
        <path
          fill="#EA4335"
          d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1C6.2 6.9 8.9 4.8 12 4.8z"
        />
      </svg>
    </span>
  );
}
