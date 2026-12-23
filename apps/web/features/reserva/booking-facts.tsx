import { formatTimeRange } from "@racha/core";
import { dawnLabel, fullDayLabel } from "./labels";

/** Quando e onde, do mesmo jeito antes e depois de pedir. */
export function BookingFacts({
  startsAt,
  endsAt,
  courtName,
  children,
}: {
  startsAt: number;
  endsAt: number;
  courtName: string;
  children?: React.ReactNode;
}) {
  const dawn = dawnLabel(startsAt);
  return (
    <div className="leading-snug">
      <p className="text-lg font-semibold">
        <span className="block">{fullDayLabel(startsAt)}</span>
        <span className="block tabular-nums">{formatTimeRange({ startsAt, endsAt })}</span>
      </p>
      {dawn && <p className="font-medium first-letter:uppercase">{dawn}</p>}
      <p className="mt-1 break-words text-muted-foreground">{courtName}</p>
      {children}
    </div>
  );
}
