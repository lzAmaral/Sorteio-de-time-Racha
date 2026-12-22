"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { messageOf } from "@/lib/api";
import { isInAppBrowser, signInWithGoogle, takeSignInError } from "./session";

/** Entrada do painel, mostrada na própria tela que a pessoa tentou abrir. */
export function SignIn({ problem }: { problem?: string }) {
  const [error, setError] = useState(problem);
  const [notice, setNotice] = useState<string>();
  // O HTML é estático: o aparelho só é conhecido depois que a página abre.
  const [inApp, setInApp] = useState(false);

  useEffect(() => {
    setInApp(isInAppBrowser());
    const returned = takeSignInError();
    if (returned?.isFailure) setError(returned.message);
    else setNotice(returned?.message);
  }, []);

  return (
    <main className="flex flex-1 flex-col justify-center gap-6 pb-16">
      <div>
        <h1 className="text-3xl leading-tight font-semibold tracking-tight text-balance">
          Sua quadra alugada pelo celular
        </h1>
        <p className="mt-3 text-lg leading-snug text-muted-foreground">
          O cliente escolhe o horário no seu link e você só confirma.
        </p>
      </div>

      {error ? <Alert variant="destructive">{error}</Alert> : notice && <Alert>{notice}</Alert>}

      {inApp ? (
        <OpenInBrowser onError={setError} />
      ) : (
        <div className="grid gap-3">
          <GoogleButton onError={setError} />
          <p className="text-center text-muted-foreground">
            Montar a página é grátis. Você só paga para publicar.
          </p>
        </div>
      )}
    </main>
  );
}

/** O Google recusa o login dentro de outro aplicativo, e a tela de erro dele não ajuda. */
function OpenInBrowser({ onError }: { onError: (message?: string) => void }) {
  return (
    <div className="grid gap-4">
      <div>
        <h2 className="text-lg font-semibold">Abra no navegador para entrar</h2>
        <p className="mt-1 text-muted-foreground">
          O Google não deixa entrar por dentro do WhatsApp ou do Instagram. Copie o link e cole
          no Chrome ou no Safari.
        </p>
      </div>
      <CopyButton size="lg" text={window.location.href}>
        Copiar link
      </CopyButton>
      <GoogleButton variant="ghost" onError={onError} label="Tentar entrar por aqui" />
    </div>
  );
}

export function GoogleButton({
  onError,
  label = "Entrar com Google",
  variant = "default",
}: {
  onError: (message?: string) => void;
  label?: string;
  variant?: "default" | "ghost";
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
    <Button size="lg" variant={variant} className="w-full" loading={opening} onClick={enter}>
      {variant === "default" && <GoogleMark />}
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
