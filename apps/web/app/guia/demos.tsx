"use client";

import { useState } from "react";
import { Check, Copy, Menu, X } from "lucide-react";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { BackLink } from "@/components/ui/back-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { CourtHeader } from "@/components/ui/court-header";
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
import { Segmented } from "@/components/ui/segmented";
import { SlotRow } from "@/components/ui/slot-row";
import { Stepper } from "@/components/ui/stepper";
import { TabStrip } from "@/components/ui/tab-strip";
import { Textarea } from "@/components/ui/textarea";
import { toast, Toaster } from "@/components/ui/toast";

const COURTS = ["Society 1", "Society 2", "Areia"].map((label) => ({ value: label, label }));
const DAYS = ["hoje, 23", "qui. 24", "sex. 25", "sáb. 26", "dom. 27", "seg. 28", "ter. 29"].map(
  (label) => ({ value: label, label }),
);
const WEEKDAYS = ["seg.", "ter.", "qua.", "qui.", "sex.", "sáb.", "dom."];

const VARIANTS = [
  { variant: "default", label: "Reservar" },
  { variant: "outline", label: "Copiar código" },
  { variant: "ghost", label: "Voltar" },
  { variant: "destructive", label: "Recusar" },
] as const;

function Section({ title, rule, children }: { title: string; rule: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="type-title">{title}</h2>
      <p className="mt-1 mb-4 text-muted-foreground">{rule}</p>
      {children}
    </section>
  );
}

export function GuideDemos() {
  const [sending, setSending] = useState(false);
  const [court, setCourt] = useState(COURTS[0]!.value);
  const [day, setDay] = useState(DAYS[0]!.value);
  const [teams, setTeams] = useState(2);

  function send() {
    setSending(true);
    setTimeout(() => setSending(false), 2000);
  }

  return (
    <Toaster>
      <Section
        title="Topo e dias"
        rule="O azul é o piso da quadra: leva o nome da tela e, dentro dele, a troca de quadra."
      >
        <CourtHeader
          as="p"
          title="Arena do Zé"
          action={
            <Button variant="court" size="icon" aria-label="Menu">
              <Menu />
            </Button>
          }
        >
          <p className="mt-1">Rua dos Navegantes, 1200, Boa Viagem</p>
          <Segmented
            legend="Quadra"
            options={COURTS}
            value={court}
            onChange={setCourt}
            className="mt-4"
          />
        </CourtHeader>
        <TabStrip legend="Dia" options={DAYS} value={day} onChange={setDay} />
        <BackLink className="mt-2">Voltar aos horários</BackLink>
      </Section>

      <Section
        title="Linhas do dia"
        rule="As mesmas na página da quadra e na agenda. Livre é cheio, ocupado é riscado, pedido é tracejado."
      >
        <div className="grid gap-1">
          <SlotRow variant="free" time="17h" label="Livre" aside={"R$\u00a090 por hora"} onClick={() => {}} />
          <SlotRow variant="busy" time="18h às 20h" label="Ocupado" />
          <SlotRow variant="pending" time="20h30" label="Bruno Lira" aside="48 min" onClick={() => {}} />
          <SlotRow
            variant="booked"
            time="21h30"
            label="Wellington da Conceição Ferreira Júnior"
            aside={
              <Badge variant="success" size="sm">
                Pago
              </Badge>
            }
            onClick={() => {}}
          />
        </div>
      </Section>

      <Section title="Escolhas" rule="Escolhido é tinta. Azul é só para a ação.">
        <div className="grid gap-6">
          <OptionGroup legend="Duração">
            {["1h", "1h30", "2h"].map((label, i) => (
              <Option key={label} name="duracao" value={label} defaultChecked={i === 0} disabled={i === 2}>
                {label}
              </Option>
            ))}
          </OptionGroup>
          <OptionGroup legend="Dias em que abre (marca mais de um)" scroll>
            {WEEKDAYS.map((label, i) => (
              <Option key={label} multiple name="abre" value={i} defaultChecked={i < 3}>
                {label}
              </Option>
            ))}
          </OptionGroup>
          <div className="flex items-center justify-between">
            <p className="font-semibold">Quantos times</p>
            <Stepper
              value={teams}
              lessLabel="Um time a menos"
              moreLabel="Um time a mais"
              onLess={teams > 2 ? () => setTeams(teams - 1) : undefined}
              onMore={teams < 8 ? () => setTeams(teams + 1) : undefined}
            />
          </div>
        </div>
      </Section>

      <Section title="Botões" rule="Um azul por tela: a próxima coisa a fazer, mesmo quando ela abre o WhatsApp.">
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
            <Button variant="link">Ação de texto</Button>
            <Button size="icon" variant="outline" aria-label="Copiar">
              <Copy />
            </Button>
            <Button size="icon" variant="ghost" aria-label="Fechar">
              <X />
            </Button>
            <Button size="icon" variant="selected" aria-label="Ligado" aria-pressed>
              <Check />
            </Button>
          </div>
          <CopyButton variant="outline" text="https://vaiterracha.app/q/arena-do-ze">
            Copiar link
          </CopyButton>
        </div>
      </Section>

      <Section title="Situação da reserva" rule="Sempre com palavra. A cor sozinha não diz nada para quem não a distingue.">
        <div className="flex flex-wrap gap-2">
          <Badge variant="success">Confirmada</Badge>
          <Badge variant="pending">Esperando a quadra</Badge>
          <Badge variant="destructive">Recusada</Badge>
          <Badge variant="neutral">Horário fixo</Badge>
          <Badge variant="success" size="sm">
            Pago
          </Badge>
          <Badge variant="pending" size="sm">
            A pagar
          </Badge>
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
            <Input id="endereco" defaultValue="arena-do-ze" disabled />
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
          <Alert variant="pending" title="Falta avisar a quadra">
            É pela sua mensagem que ela fica sabendo do pedido.
          </Alert>
          <Alert variant="destructive" title="Sem internet">
            Confira a conexão e tente de novo.
          </Alert>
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
                  Quarta, 23/12, das 20h30 às 22h. O horário volta a ficar livre.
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
        <div className="min-w-0 flex-1">
          <p className="type-display">R$ 210,00</p>
          <p className="truncate text-muted-foreground">hoje, 23/12 · Society 1</p>
        </div>
        <Button size="lg">Reservar</Button>
      </ActionBar>
    </Toaster>
  );
}
