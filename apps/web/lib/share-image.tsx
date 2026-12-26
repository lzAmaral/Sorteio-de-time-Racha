import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { SITE_NAME } from "@/lib/site";

export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 };

const BLUE = "#1846d6"; // --primary
const WHITE = "#ffffff"; // --primary-foreground

/** A camisa da marca, a mesma de `app/icon.svg`. O satori só aceita SVG dentro de `<img>`. */
const SHIRT = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="64" height="64" fill="none" stroke="${WHITE}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/></svg>`,
)}`;

/**
 * A imagem que aparece quando o link cai no grupo do WhatsApp: o topo azul do produto, com a
 * letra dele. Gerada no build; a fonte vem do disco porque o satori não lê woff2.
 */
export async function shareImage({ title, support }: { title: string[]; support: string }) {
  const font = await readFile(join(process.cwd(), "assets/archivo-extra-condensed-bold.ttf"));
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: BLUE,
          color: WHITE,
          padding: "64px 72px",
          fontFamily: "Archivo",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 52 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- satori só aceita <img> */}
          <img src={SHIRT} width={64} height={64} alt="" />
          {SITE_NAME}
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 152, lineHeight: 1 }}>
          {title.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </div>
        <div style={{ display: "flex", borderTop: `3px solid ${WHITE}`, paddingTop: 28, fontSize: 48 }}>
          {support}
        </div>
      </div>
    ),
    { ...SHARE_IMAGE_SIZE, fonts: [{ name: "Archivo", data: font, weight: 700, style: "normal" }] },
  );
}
