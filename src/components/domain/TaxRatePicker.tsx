import { type NumberMarks, taxChipChoices, type TaxPick, type TaxRateRecord } from '@/domain';

import { ChoiceChip } from './ChoiceChip';

/** The Tax Rate chips of an Entry as one named group; a tap hands back that chip's pick. */
export function TaxRatePicker({
  labelledBy,
  rates,
  pick,
  marks,
  onPick,
  onPressedTap,
  disabled,
}: {
  labelledBy: string;
  rates: readonly TaxRateRecord[];
  pick: TaxPick;
  marks: NumberMarks;
  onPick: (pick: TaxPick) => void;
  /** A tap on the pressed chip: it picks nothing new, so the caller decides what it means. */
  onPressedTap?: (pick: TaxPick) => void;
  disabled?: boolean;
}) {
  return (
    <div role="group" aria-labelledby={labelledBy} className="flex flex-wrap gap-2">
      {taxChipChoices(rates, pick, marks).map((chip) => (
        <ChoiceChip
          key={chip.key}
          pressed={chip.pressed}
          disabled={disabled}
          onPick={() => {
            if (!chip.pressed) onPick(chip.pick);
            else onPressedTap?.(chip.pick);
          }}
        >
          {chip.label}
        </ChoiceChip>
      ))}
    </div>
  );
}
