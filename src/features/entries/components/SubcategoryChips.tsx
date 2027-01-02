import { showAllSubcategoriesText } from '@/components/domain/category-search-texts';
import { ChoiceChip } from '@/components/domain/ChoiceChip';
import { Button } from '@/components/ui/button';
import type { Category, CategoryId } from '@/domain';
import { NO_SUBCATEGORY_TEXT } from '@/shared/lib/common-texts';
import { spendHeldKeys } from '@/shared/lib/second-press';
import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

/** With more Subcategories than this, only the first ones show until asked for. */
const MOST_UNFOLDED = 9;
const FIRST_SHOWN = 8;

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
  const group = useRef<HTMLDivElement>(null);
  const parentId = choices[0]?.parentId ?? null;
  // Opened belongs to the Category: another one starts closed again.
  const [openedFor, setOpenedFor] = useState<CategoryId | null>(null);
  if (openedFor !== null && openedFor !== parentId) setOpenedFor(null);
  if (choices.length === 0) return null;
  const folded = choices.length > MOST_UNFOLDED && openedFor !== parentId;
  const shown = folded
    ? choices.filter((c, index) => index < FIRST_SHOWN || c.id === value)
    : choices;
  const options = [
    { id: null, label: NO_SUBCATEGORY_TEXT },
    ...shown.map((c) => ({ id: c.id, label: c.name })),
  ];

  const showAll = (): void => {
    const firstNew = choices.findIndex((c) => !shown.includes(c));
    flushSync(() => {
      setOpenedFor(parentId);
    });
    // A key still held must not pick the chip that gets the focus.
    spendHeldKeys();
    // "No subcategory" stands before the choices.
    group.current?.querySelectorAll('button')[firstNew + 1]?.focus();
  };
  return (
    <div className="space-y-1.5">
      <span id={labelId} className="text-sm font-medium">
        Subcategory
      </span>
      <div ref={group} role="group" aria-labelledby={labelId} className="flex flex-wrap gap-2">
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
        {folded && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-auto min-h-8 max-w-full min-w-0 shrink wrap-anywhere whitespace-normal"
            onClick={showAll}
          >
            {showAllSubcategoriesText(choices.length)}
          </Button>
        )}
      </div>
    </div>
  );
}
