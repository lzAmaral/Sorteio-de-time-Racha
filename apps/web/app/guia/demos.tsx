"use client";

import { useState } from "react";
import { Check, Clock, Copy, MessageCircle, X } from "lucide-react";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerKeyboardProvider,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Option, OptionGroup } from "@/components/ui/option";
import { Textarea } from "@/components/ui/textarea";
import { toast, Toaster } from "@/components/ui/toast";

const DAYS = ["hoje", "qui.", "sex.", "sáb.", "dom.", "seg.", "ter."];
const TIMES = [
  { time: "18h00", price: "R$ 120" },
  { time: "18h30", price: "R$ 130" },
  { time: "19h00", price: "R$ 140", taken: true },
  { time: "20h30", price: "R$ 140" },
  { time: "22h00", price: "R$ 110" },
];

const VARIANTS = [
  { variant: "default", label: "Pedir reserva" },
  { variant: "whatsapp", label: "Avisar a quadra" },
  { variant: "outline", label: "Copiar código" },
  { variant: "secondary", label: "Ver regras" },
  { variant: "ghost", label: "Voltar" },
  { variant: "destructive", label: "Recusar" },
] as const;

function Section({ title, rule, children }: { title: string; rule: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 mb-4 text-muted-foreground">{rule}</p>
      {children}
    </section>
  );
}

export function GuideDemos() {
  const [sending, setSending] = useState(false);

  function send() {
    setSending(true);
    setTimeout(() => setSending(false), 2000);
  }

  return (
    <Toaster>
      <Section title="Escolhas" rule="Dia, quadra, horário, duração e plano. O escolhido fica preto; o ocupado, riscado.">
        <div className="grid gap-6">
          <OptionGroup legend="Dia" scroll>
            {DAYS.map((day, i) => (
              <Option key={day} name="dia" value={i} defaultChecked={i === 0} description={23 + i}>
                {day}
              </Option>
            ))}
          </OptionGroup>
          <OptionGroup legend="Horário">
            {TIMES.map(({ time, price, taken }) => (
              <Option
                key={time}
                name="horario"
                value={time}
                disabled={taken}
                defaultChecked={time === "20h30"}
                description={taken ? "ocupado" : price}
              >
                {time}
              </Option>
            ))}
          </OptionGroup>
          <OptionGroup legend="Dias em que abre (marca mais de um)" scroll>
            {DAYS.slice(1).map((day, i) => (
              <Option key={day} multiple name="abre" value={i} defaultChecked={i < 3}>
                {day}
              </Option>
            ))}
          </OptionGroup>
        </div>
      </Section>

      <Section title="Botões" rule="Um laranja por tela: a próxima coisa a fazer. Se ela abre o WhatsApp, é o verde.">
        <div className="grid gap-3">
          {VARIANTS.map(({ variant, label }) => (
            <div key={variant} className="flex flex-wrap items-center gap-2">
              <Button variant={variant}>{label}</Button>
              <Button variant={variant} disabled>
                {label}
              </Button>
            </div>
          ))}
          <Button size="lg" loading={sending} onClick={send}>
            {sending ? "Enviando pedido…" : "Toque para ver o envio"}
          </Button>
          <div className="flex items-center gap-4">
            <Button size="sm" variant="outline">
              Pequeno
            </Button>
            <Button size="icon-sm" variant="outline" aria-label="Copiar">
              <Copy />
            </Button>
            <Button size="icon" variant="ghost" aria-label="Fechar">
              <X />
            </Button>
            <Button size="icon" variant="selected" aria-label="Ligado" aria-pressed>
              <Check />
            </Button>
          </div>
          <CopyButton variant="outline" text="https://vaiterracha.app/q/arena-do-bairro">
            Copiar link
          </CopyButton>
        </div>
      </Section>

      <Section title="Situação da reserva" rule="Sempre com palavra. A cor sozinha não diz nada para quem não a distingue.">
        <div className="flex flex-wrap gap-2">
          <Badge variant="pending">
            <Clock /> Esperando a quadra
          </Badge>
          <Badge variant="success">
            <Check /> Confirmada
          </Badge>
          <Badge variant="destructive">
            <X /> Recusada
          </Badge>
          <Badge variant="outline">Horário fixo</Badge>
          <Badge variant="secondary">Expirada</Badge>
        </div>
      </Section>

      <Section title="Campos" rule="O erro diz como corrigir e nunca apaga o que foi digitado.">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="nome">Seu nome</FieldLabel>
            <Input id="nome" placeholder="Como a quadra vai te chamar" autoComplete="name" />
          </Field>
          <Field data-invalid>
            <FieldLabel htmlFor="celular">Celular com DDD</FieldLabel>
            <Input
              id="celular"
              type="tel"
              inputMode="numeric"
              defaultValue="99876-5432"
              aria-invalid
              aria-describedby="celular-erro"
            />
            <FieldError id="celular-erro">Falta o DDD. Exemplo: (81) 99876-5432</FieldError>
          </Field>
          <Field data-disabled>
            <FieldLabel htmlFor="endereco">Endereço da página</FieldLabel>
            <Input id="endereco" defaultValue="arena-do-bairro" disabled />
            <FieldDescription>Você poderá trocar depois de publicar.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="regras">Regras de cancelamento</FieldLabel>
            <Textarea id="regras" placeholder="Ex.: grátis até 6 horas antes" />
          </Field>
          <Field>
            <FieldLabel htmlFor="abre">Abre às</FieldLabel>
            <NativeSelect id="abre" defaultValue="18:00">
              {["17:00", "17:30", "18:00", "18:30"].map((time) => (
                <option key={time} value={time}>
                  {time.replace(":", "h")}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </FieldGroup>
      </Section>

      <Section title="Aviso na tela" rule="Fica até a situação mudar. O de falha diz o que fazer agora.">
        <div className="grid gap-3">
          <Alert>Estas mudanças ainda não foram salvas.</Alert>
          <Alert variant="destructive">Sem internet. Confira a conexão e tente de novo.</Alert>
        </div>
      </Section>

      <Section title="Folha e aviso" rule="Folha para uma decisão rápida sem sair da tela. Aviso só para o que dá para desfazer.">
        <div className="flex flex-wrap gap-2">
          <Drawer showSwipeHandle>
            <DrawerTrigger render={<Button variant="outline" />}>Abrir folha</DrawerTrigger>
            <DrawerContent>
              <DrawerHeader>
                <DrawerTitle>Recusar o pedido de Tiago?</DrawerTitle>
                <DrawerDescription>
                  Quarta, 23/12, das 20h30 às 22h00. O horário volta a ficar livre.
                </DrawerDescription>
              </DrawerHeader>
              <DrawerFooter className="pt-4">
                <DrawerClose render={<Button variant="destructive" size="lg" />}>Recusar pedido</DrawerClose>
                <DrawerClose render={<Button variant="ghost" size="lg" />}>Voltar</DrawerClose>
              </DrawerFooter>
            </DrawerContent>
          </Drawer>
          <Drawer disablePointerDismissal>
            <DrawerTrigger render={<Button variant="outline" />}>Folha com campo</DrawerTrigger>
            <DrawerKeyboardProvider>
              <DrawerContent>
                <DrawerHeader>
                  <DrawerTitle>Nova reserva</DrawerTitle>
                </DrawerHeader>
                <Field className="p-4">
                  <FieldLabel htmlFor="nome-na-folha">Nome</FieldLabel>
                  <Input id="nome-na-folha" placeholder="Quem está reservando" />
                </Field>
                <DrawerFooter className="pb-[calc(1rem+var(--drawer-keyboard-inset,0px))]">
                  <DrawerClose render={<Button size="lg" />}>Reservar</DrawerClose>
                </DrawerFooter>
              </DrawerContent>
            </DrawerKeyboardProvider>
          </Drawer>
          <Button
            variant="outline"
            onClick={() =>
              toast.add({
                title: "Pedido recusado",
                type: "success",
                timeout: 5000,
                actionProps: { children: "Desfazer", onClick: () => toast.close() },
              })
            }
          >
            Mostrar aviso
          </Button>
        </div>
      </Section>

      <p className="mt-10 mb-6 text-muted-foreground">
        Embaixo, a barra com o resumo e a ação principal. Ela fica presa ao rodapé enquanto a tela rola.
      </p>

      <ActionBar>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-xl font-semibold tabular-nums">R$ 210,00</p>
          <p className="truncate text-sm text-muted-foreground">hoje, 20h30 às 22h00</p>
        </div>
        <Button size="lg">
          <MessageCircle /> Pedir reserva
        </Button>
      </ActionBar>
    </Toaster>
  );
}
