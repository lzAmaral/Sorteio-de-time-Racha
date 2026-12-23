import type { MetadataRoute } from "next";
import { LEGAL_UPDATED_AT, SITE_URL } from "@/lib/site";

// Obrigatório com `output: "export"` (ADR-0006): rota gerada no build.
export const dynamic = "force-static";

/**
 * Sitemap pela convenção do App Router (servido em /sitemap.xml).
 * Só entram as páginas abertas. Painel, reserva e lista de presença ficam fora da busca.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: `${SITE_URL}/`,
      lastModified: new Date("2026-12-23"),
      changeFrequency: "monthly",
      priority: 1,
    },
    {
      url: `${SITE_URL}/quadras`,
      lastModified: new Date("2026-12-23"),
      changeFrequency: "monthly",
      priority: 0.9,
    },
    ...["termos", "privacidade"].map((page) => ({
      url: `${SITE_URL}/${page}`,
      lastModified: new Date(LEGAL_UPDATED_AT),
      changeFrequency: "yearly" as const,
      priority: 0.2,
    })),
  ];
}
