import { defineConfig } from "vitest/config";

export default defineConfig({
  // Os testes sobem o Worker de verdade, com banco. A disputa por horário faz 150 pedidos e
  // leva 2 s aqui, mas passou dos 5 s padrão na máquina do CI.
  test: { testTimeout: 20_000, hookTimeout: 30_000 },
});
