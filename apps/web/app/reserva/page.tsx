import type { Metadata } from "next";
import Link from "next/link";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: `Sua reserva — ${SITE_NAME}`,
  robots: { index: false, follow: false },
};

/** Página provisória de `/reserva/:token`, entregue pelo Worker. A T06 a substitui. */
export default function ReservaPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Sua reserva</h1>
      <p className="text-muted-foreground">Em breve você vai acompanhar sua reserva por aqui.</p>
      <Link
        href="/"
        className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 font-medium text-primary-foreground"
      >
        Sortear times
      </Link>
    </main>
  );
}
