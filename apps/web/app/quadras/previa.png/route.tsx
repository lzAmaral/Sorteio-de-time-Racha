import { ImageResponse } from "next/og";
import { MONTHLY_PRICE } from "@/features/oferta/price";
import { SITE_NAME } from "@/lib/site";

// Obrigatório com `output: "export"` (ADR-0006): rota gerada no build.
export const dynamic = "force-static";

/*
 * Imagem da prévia do link de `/quadras`. É uma rota com ".png" no nome, e não a convenção
 * `opengraph-image`: aquela gera um arquivo sem extensão, que só vai ao ar como imagem com uma
 * regra em `apps/api/scripts/generate-headers.mjs`.
 */

const BG = "#ffffff"; // --background
const INK = "#18181b"; // --foreground
const BRAND = "#f97316"; // --primary
const MUTED = "#52525b"; // --muted-foreground

/** A camisa da marca. O satori só aceita SVG dentro de `<img>`. */
const SHIRT = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/></svg>`,
)}`;

export function GET() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: BG,
          padding: "72px 80px",
          color: INK,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 36, fontWeight: 700 }}>
          <div
            style={{
              display: "flex",
              width: 76,
              height: 76,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 18,
              background: BRAND,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- satori só aceita <img> */}
            <img src={SHIRT} width={44} height={44} alt="" />
          </div>
          {SITE_NAME}
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 96, fontWeight: 700, letterSpacing: -4, lineHeight: 1.05 }}>
          <span>Chega de responder</span>
          <span>“tem horário hoje?”</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 38, color: MUTED }}>
          <span>O cliente pede pelo link. Você só confirma.</span>
          <span style={{ color: INK }}>{`${MONTHLY_PRICE} por mês, sem comissão`}</span>
        </div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
