import { encode } from "uqr";

/** QR code do Pix. Carregue sob demanda: quase todo mundo paga no mesmo celular. */
export default function QrCode({ text }: { text: string }) {
  const { data, size } = encode(text, { ecc: "M", border: 2 });
  const path = data
    .flatMap((row, y) => row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : "")))
    .join("");
  return (
    <svg
      role="img"
      aria-label="QR code do Pix"
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="mx-auto w-full max-w-72 rounded-lg bg-background text-foreground"
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}
