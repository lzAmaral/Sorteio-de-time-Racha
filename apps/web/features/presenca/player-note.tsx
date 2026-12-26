/** O que a lista diz de um nome, à direita dele: "você", "goleiro" ou os dois. */
export function PlayerNote({ isOwn, goalkeeper }: { isOwn: boolean; goalkeeper: boolean }) {
  const note = [isOwn && "você", goalkeeper && "goleiro"].filter(Boolean).join(", ");
  return note && <span className="shrink-0 font-semibold text-muted-foreground">{note}</span>;
}
