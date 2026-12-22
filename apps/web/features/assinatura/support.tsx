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
  isMain = false,
}: {
  message: string;
  label: string;
  /** É a ação principal da tela. */
  isMain?: boolean;
}) {
  if (!SALES_WHATSAPP) {
    return <p className="font-medium">Fale com quem te apresentou o VaiTerRacha.</p>;
  }
  return (
    <a
      href={`https://wa.me/${SALES_WHATSAPP}?text=${encodeURIComponent(message)}`}
      target="_blank"
      rel="noopener"
      className={buttonVariants({
        variant: isMain ? "whatsapp" : "outline",
        size: "lg",
        className: "w-full",
      })}
    >
      <MessageCircle /> {label}
    </a>
  );
}
