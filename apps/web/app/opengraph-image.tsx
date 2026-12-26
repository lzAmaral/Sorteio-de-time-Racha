import { SHARE_IMAGE_SIZE, shareImage } from "@/lib/share-image";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";

// Obrigatório com `output: "export"` (ADR-0006): rota gerada no build.
export const dynamic = "force-static";

export const size = SHARE_IMAGE_SIZE;
export const contentType = "image/png";
export const alt = `${SITE_NAME} — ${SITE_TAGLINE}`;

export default function OpengraphImage() {
  return shareImage({
    title: ["Cola a lista.", "Sai com os times."],
    support: "Grátis, sem cadastro, funciona sem internet",
  });
}
