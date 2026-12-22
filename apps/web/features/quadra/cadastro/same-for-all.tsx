import { Option, OptionGroup } from "@/components/ui/option";

/** Pergunta de quem tem mais de uma quadra. Quase sempre a resposta é "igual". */
export function SameForAll({
  legend,
  value,
  onChange,
}: {
  legend: string;
  value: boolean;
  onChange: (same: boolean) => void;
}) {
  return (
    <OptionGroup legend={legend}>
      <Option name={legend} checked={value} onChange={() => onChange(true)}>
        Igual em todas
      </Option>
      <Option name={legend} checked={!value} onChange={() => onChange(false)}>
        Muda por quadra
      </Option>
    </OptionGroup>
  );
}
