/** Coluna branca de celular. No computador, fica centralizada. */
export const PageColumn = ({ children }: { children: React.ReactNode }) => (
  <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-background px-4">
    {children}
  </div>
);
