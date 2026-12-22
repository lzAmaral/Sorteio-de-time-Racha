import { cn } from "cn";
import { MessageCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/** WhatsApp de vendas, só números com 55 e DDD. */
const SALES_WHATSAPP = process.env.NEXT_PUBLIC_SALES_WHATSAPP;

/**
 * Com quem falar. Sem o número configurado, aponta quem vendeu, em vez de um botão que não
 * leva a ninguém. `message` já vai escrita, e não pode levar código Pix nem ID da compra.
 */
export function Support({
  message,
  label,
  otherwise,
  isMain = false,
}: {
  message: string;
  label: string;
  /** Texto para quando não há número. */
  otherwise: string;
  /** É a ação principal da tela. */
  isMain?: boolean;
}) {
  if (!SALES_WHATSAPP) return <p>{otherwise}</p>;
  return (
    <a
      href={`https://wa.me/${SALES_WHATSAPP}?text=${encodeURIComponent(message)}`}
      target="_blank"
      rel="noopener"
      className={cn(
        buttonVariants({ variant: isMain ? "whatsapp" : "outline", size: "lg" }),
        "w-full",
      )}
    >
      <MessageCircle /> {label}
    </a>
  );
}
