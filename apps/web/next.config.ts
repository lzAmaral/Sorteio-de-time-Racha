import type { NextConfig } from "next";

/** O guia de componentes (`app/guia/page.dev.tsx`) não vai para o site publicado. */
const withGuide = process.env.NODE_ENV === "development" || process.env.GUIA === "1";

const nextConfig: NextConfig = {
  transpilePackages: ["@racha/core", "@racha/contracts"],
  pageExtensions: withGuide ? ["dev.tsx", "tsx", "ts"] : ["tsx", "ts"],
  // Site 100% estático: o build gera `out/`, e o Worker de `apps/api` o serve
  // junto com a API (ADR-0008). Sem runtime de servidor do Next.
  output: "export",
};

export default nextConfig;
