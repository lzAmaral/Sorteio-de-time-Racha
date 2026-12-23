import type { Arena, BillingPlan } from "@racha/contracts";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { isApiError, messageOf } from "@/lib/api";
import { planName } from "./plans";
import { Support } from "./support";

/** O botão que gera o Pix e o que fazer quando ele não sai. */
export function PayBar({
  arena,
  plan,
  label,
  isOpening,
  failure,
  onPay,
  children,
}: {
  arena: Arena;
  plan: BillingPlan;
  label: string;
  isOpening: boolean;
  failure: unknown;
  onPay: () => void;
  children?: React.ReactNode;
}) {
  // AbacatePay fora do ar ou ainda sem conta: o código é o mesmo, e insistir pode não
  // resolver. Falar com a gente resolve nos dois casos.
  const needsHelp = isApiError(failure, "payment_provider_error");
  return (
    <ActionBar className="flex-wrap">
      {failure !== undefined && (
        <Alert variant="destructive">
          {messageOf(failure)} {needsHelp && "Nada foi cobrado."}
        </Alert>
      )}
      {needsHelp && (
        <Support
          isMain
          label="Falar no WhatsApp"
          otherwise="Chame quem te apresentou o VaiTerRacha. Seu cadastro está salvo."
          message={`Oi! Quero assinar o VaiTerRacha para a ${arena.name}, por ${planName(plan)}.`}
        />
      )}
      <Button
        size="lg"
        variant={needsHelp ? "outline" : "default"}
        className="w-full"
        loading={isOpening}
        onClick={onPay}
      >
        {isOpening ? "Gerando o Pix…" : needsHelp ? "Tentar de novo" : label}
      </Button>
      <p className="w-full text-center text-sm text-balance text-muted-foreground">
        Mudou de ideia em 7 dias? Devolvemos tudo. Ao pagar, você aceita os{" "}
        <a href="/termos" target="_blank" rel="noopener" className="underline underline-offset-4">
          termos de uso
        </a>
        .
      </p>
      {children}
    </ActionBar>
  );
}
