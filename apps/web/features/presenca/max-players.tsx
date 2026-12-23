import { NativeSelect } from "@/components/ui/native-select";

/** Limites do contrato (`rachaInput`). */
const [MIN_PLAYERS, MAX_PLAYERS] = [2, 60];

/** Quantos jogam: ao criar a lista e ao editar. */
export function MaxPlayersSelect({
  value,
  onChange,
  ...props
}: {
  id: string;
  "aria-describedby": string;
  value: number;
  onChange: (maxPlayers: number) => void;
}) {
  return (
    <NativeSelect
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
      {...props}
    >
      {Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, index) => (
        <option key={index} value={index + MIN_PLAYERS}>
          {index + MIN_PLAYERS} jogadores
        </option>
      ))}
    </NativeSelect>
  );
}
