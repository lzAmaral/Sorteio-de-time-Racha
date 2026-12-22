import * as z from "zod";

/*
 * As rotas `/api/auth/*` são do better-auth, com formato próprio de entrada, saída e erro.
 * A tela usa o cliente dele. Aqui fica só o que o resto do sistema precisa da conta.
 */

export const account = z.strictObject({
  id: z.string().min(1),
  name: z.string(),
  email: z.email(),
});

export type Account = z.output<typeof account>;
