"use client";

import type { BILLING_PLANS } from "@racha/contracts";
import { formatCents, whatsAppShareUrl } from "@racha/core";
import { ArrowLeft, MessageCircle } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { PanelGate } from "./panel";

/*
 * Provisória: a T08 troca esta tela pela compra com Pix. O tipo obriga os valores a serem os
 * do contrato, sem trazer o Zod para cá.
 */
const PLANS: typeof BILLING_PLANS = {
  mensal: { months: 1, amountCents: 9_700 },
  trimestral: { months: 3, amountCents: 24_700 },
};

/** WhatsApp de vendas, só números com 55 e DDD. Sem ele, a tela não promete um botão. */
const SALES_WHATSAPP = process.env.NEXT_PUBLIC_SALES_WHATSAPP;

export function SubscriptionScreen() {
  return (
    <PanelGate>
      {({ arena }) => (
        <>
          <header className="flex h-16 items-center">
            <Link
              href="/painel"
              aria-label="Voltar ao início"
              className={buttonVariants({ variant: "ghost", size: "icon", className: "-ml-3" })}
            >
              <ArrowLeft />
            </Link>
          </header>
          <main className="flex-1 pb-8">
            <h1 className="text-2xl leading-tight font-semibold tracking-tight">
              {arena && arena.publishedAt !== null
                ? "Renove para receber pedidos"
                : "Assine para colocar a página no ar"}
            </h1>
            <p className="mt-2 text-muted-foreground">
              Reservas sem limite. O aluguel cai direto na sua conta, sem comissão.
            </p>
            <dl className="mt-6 divide-y border-y">
              {Object.values(PLANS).map(({ months, amountCents }) => (
                <div key={months} className="flex items-baseline justify-between gap-3 py-4">
                  <dt className="text-lg">{months === 1 ? "1 mês" : `${months} meses`}</dt>
                  <dd className="text-right">
                    <span className="text-xl font-semibold tabular-nums">
                      {formatCents(amountCents)}
                    </span>
                    {months > 1 && (
                      <span className="block text-sm text-muted-foreground tabular-nums">
                        {formatCents(Math.round(amountCents / months))} por mês
                      </span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 text-lg font-medium">
              Fale com a gente para {arena && arena.publishedAt !== null ? "renovar" : "assinar"}
            </p>
            {SALES_WHATSAPP ? (
              <a
                href={salesUrl(SALES_WHATSAPP, arena?.name)}
                target="_blank"
                rel="noopener"
                className={buttonVariants({ variant: "whatsapp", size: "lg", className: "mt-3 w-full" })}
              >
                <MessageCircle /> Chamar no WhatsApp
              </a>
            ) : (
              <p className="mt-1 text-muted-foreground">
                Chame quem te apresentou o VaiTerRacha. Seu cadastro está salvo.
              </p>
            )}
          </main>
        </>
      )}
    </PanelGate>
  );
}

const salesUrl = (phone: string, arenaName?: string) =>
  whatsAppShareUrl(`Oi! Quero assinar o VaiTerRacha${arenaName ? ` para a ${arenaName}` : ""}.`).replace(
    "wa.me/",
    `wa.me/${phone}`,
  );
