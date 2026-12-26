import { dawnLabel } from "./labels";

/** "Madrugada de quarta para quinta", embaixo do dia. Não aparece nos outros horários. */
export function DawnNote({ startsAt }: { startsAt: number }) {
  const dawn = dawnLabel(startsAt);
  return dawn && <p className="font-semibold first-letter:uppercase">{dawn}</p>;
}
