import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@racha/core"],
  // Site 100% estático: o build gera `out/`, e o Worker de `apps/api` o serve
  // junto com a API (ADR-0008). Sem runtime de servidor do Next.
  output: "export",
};

export default nextConfig;
