import { MONTHLY_PRICE } from "@/features/oferta/price";
import { shareImage } from "@/lib/share-image";

// Obrigatório com `output: "export"` (ADR-0006): rota gerada no build.
export const dynamic = "force-static";

/*
 * Imagem da prévia do link de `/quadras`. É uma rota com ".png" no nome, e não a convenção
 * `opengraph-image`: aquela gera um arquivo sem extensão, que só vai ao ar como imagem com uma
 * regra em `apps/api/scripts/generate-headers.mjs`.
 */
export function GET() {
  return shareImage({
    title: ["Chega de responder", "“tem horário hoje?”"],
    support: `${MONTHLY_PRICE} por mês, sem comissão`,
  });
}
