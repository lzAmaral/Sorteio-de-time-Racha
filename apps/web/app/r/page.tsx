import type { Metadata } from "next";
import Link from "next/link";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: `Lista de presença — ${SITE_NAME}`,
  robots: { index: false, follow: false },
};

/** Página provisória de `/r/:token`, entregue pelo Worker. A T12 a substitui. */
export default function PresencaPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Lista de presença</h1>
      <p className="text-muted-foreground">Em breve você vai confirmar presença no racha por aqui.</p>
      <Link
        href="/"
        className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 font-medium text-primary-foreground"
      >
        Sortear times
      </Link>
    </main>
  );
}
