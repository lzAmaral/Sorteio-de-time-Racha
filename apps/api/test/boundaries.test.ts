import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

/** Roda o verificador do CI contra um repositório de mentira. */
const script = join(import.meta.dirname, "../scripts/check-boundaries.mjs");
const roots: string[] = [];

function check(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "racha-fronteiras-"));
  roots.push(root);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  const { status, stderr } = spawnSync("node", [script, root], { encoding: "utf8" });
  return { status, stderr };
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true });
});

const ARENAS = "apps/api/src/modules/arenas/courts.ts";

/** Cada caso é um arquivo e um import proibido dentro dele. */
const FORBIDDEN: [reason: string, path: string, code: string][] = [
  ["arquivo interno de outro módulo", ARENAS, `import { occupySlots } from "../bookings/slots";`],
  ["o mesmo, só o tipo", ARENAS, `import type { Booking } from "../bookings/slots.ts";`],
  ["o mesmo, em pasta interna", ARENAS, `export * from "../bookings/public";`],
  ["o mesmo, com import()", ARENAS, `const slots = await import("../bookings/slots");`],
  ["o mesmo, de fora dos módulos", "apps/api/src/app.ts", `import "./modules/bookings/slots";`],
  ["tabela de outro módulo", ARENAS, `import { bookings } from "@racha/db/bookings";`],
  ["o schema inteiro na API", ARENAS, `import { bookings } from "@racha/db/schema";`],
  ["web → db", "apps/web/lib/a.ts", `import { createDb } from "@racha/db";`],
  ["web → db, por caminho", "apps/web/lib/a.ts", `import "../../../packages/db/src/index";`],
  ["web → api", "apps/web/app/page.tsx", `import type { App } from "../../api/src/app";`],
  ["web → api, pelo nome", "apps/web/app/page.tsx", `import app from "@racha/api";`],
  ["core → app", "packages/core/src/a.ts", `import "../../../apps/web/lib/site";`],
  ["contracts → app", "packages/contracts/src/a.ts", `import "@racha/api";`],
  ["db → app", "packages/db/src/a.ts", `type T = import("../../../apps/api/src/env").Bindings;`],
  ["core → contracts", "packages/core/src/a.ts", `import { id } from "@racha/contracts";`],
];

/** As pastas existem no repositório, então o verificador conhece os pacotes. */
const SKELETON = {
  "apps/web/lib/ok.ts": `import type { Arena } from "@racha/contracts"; import { utils } from "@/lib/utils";`,
  "apps/api/src/ok.ts": `import { arenas } from "./modules/arenas"; import { createDb } from "@racha/db";`,
  "apps/api/src/modules/arenas/index.ts": `import { bookingsRoutes } from "../bookings"; import { arenas } from "@racha/db/arenas"; import "./courts";`,
  "apps/api/src/modules/bookings/public/index.ts": `import { occupySlots } from "../slots"; import { route } from "../../../route";`,
  "packages/contracts/src/ok.ts": `import { BOOKING_STATUSES } from "@racha/core"; import { z } from "zod";`,
  "packages/db/src/ok.ts": `import { BOOKING_STATUSES } from "@racha/core";`,
};

describe("fronteiras entre módulos", () => {
  it("aceita os imports permitidos", () => {
    expect(check(SKELETON)).toEqual({ status: 0, stderr: "" });
  });

  it("aponta todos os imports proibidos, com arquivo e linha", () => {
    // Um repositório só, com um arquivo por caso: o verificador precisa apontar todos.
    const cases = FORBIDDEN.map(([reason, path, code], i) => ({
      reason,
      path: path.replace(/(\.tsx?)$/, `-${i}$1`),
      code,
    }));
    const { status, stderr } = check({
      ...SKELETON,
      ...Object.fromEntries(cases.map(({ path, code }) => [path, `// linha 1\n${code}\n`])),
    });
    expect(status).toBe(1);
    for (const { reason, path } of cases) expect(stderr, reason).toContain(`${path}:2 `);
    // O título e uma linha por caso: nada permitido foi acusado.
    expect(stderr.trim().split("\n")).toHaveLength(cases.length + 1);
  });
});
