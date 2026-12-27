import { ChoiceChip } from '@/components/domain/ChoiceChip';
import type { Category, CategoryId } from '@/domain';
import { NO_SUBCATEGORY_TEXT } from '@/shared/lib/common-texts';
import { useId } from 'react';

/** The chosen Category's Subcategories as chips, "No subcategory" first. */
export function SubcategoryChips({
  choices,
  value,
  onChange,
}: {
  choices: readonly Category[];
  value: CategoryId | null;
  onChange: (id: CategoryId | null) => void;
}) {
  const labelId = useId();
  if (choices.length === 0) return null;
  const options = [
    { id: null, label: NO_SUBCATEGORY_TEXT },
    ...choices.map((c) => ({ id: c.id, label: c.name })),
  ];
  return (
    <div className="space-y-1.5">
      <span id={labelId} className="text-sm font-medium">
        Subcategory
      </span>
      <div role="group" aria-labelledby={labelId} className="flex flex-wrap gap-2">
        {options.map((option) => (
          <ChoiceChip
            key={option.id ?? 'none'}
            pressed={option.id === value}
            onPick={() => {
              onChange(option.id);
            }}
          >
            {option.label}
          </ChoiceChip>
        ))}
      </div>
    </div>
  );
}
