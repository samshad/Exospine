import { Button } from '@/components/ui/button';
import type { AccountId, CategoryId } from '@/domain';
import { ACCOUNTS_TEXT, ALL_CATEGORIES_TEXT } from '@/shared/lib/common-texts';
import { spendHeldKeys } from '@/shared/lib/second-press';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import type { ChipRow } from '../model/summary-data';
import {
  ALL_ACCOUNTS_TEXT,
  CATEGORIES_GROUP_TEXT,
  CLOSED_TAG_TEXT,
  showAllCategoriesText,
} from '../model/summary-texts';

/**
 * A named row of chips: "All" first (pressed while none is chosen), then one chip per Account or
 * Category. A row with `whileClosed` ids shows only those, then a button that shows the rest.
 */
function Chips<Id extends string>({
  name,
  allLabel,
  row,
}: {
  name: string;
  allLabel: string;
  row: ChipRow<Id>;
}) {
  const group = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState(false);
  const ids = opened ? null : (row.whileClosed ?? null);
  const shown = ids === null ? row.chips : row.chips.filter((chip) => ids.includes(chip.id));
  // The unpicked chip: the address changes later, and only then is it gone.
  const unpicked = useRef<Id | null>(null);
  useEffect(() => {
    const id = unpicked.current;
    if (id === null || row.chosen.includes(id)) return;
    unpicked.current = null;
    if (shown.some((chip) => chip.id === id)) return;
    // A key still held must not press "All", the first button of the row.
    spendHeldKeys();
    group.current?.querySelector('button')?.focus();
  });

  const showAll = (): void => {
    const firstNew = row.chips.findIndex((chip) => !shown.includes(chip));
    flushSync(() => {
      setOpened(true);
    });
    // A key still held must not press the chip that gets the focus.
    spendHeldKeys();
    // "All" stands before the chips.
    group.current?.querySelectorAll('button')[firstNew + 1]?.focus();
  };
  return (
    <div ref={group} role="group" aria-label={name} className="flex flex-wrap gap-2">
      <Button
        type="button"
        size="sm"
        className="rounded-full"
        variant={row.chosen.length === 0 ? 'default' : 'outline'}
        aria-pressed={row.chosen.length === 0}
        onClick={row.onClear}
      >
        {allLabel}
      </Button>
      {shown.map((chip) => {
        const pressed = row.chosen.includes(chip.id);
        return (
          <Button
            key={chip.id}
            type="button"
            size="sm"
            className="max-w-full rounded-full"
            variant={pressed ? 'default' : 'outline'}
            aria-pressed={pressed}
            onClick={() => {
              unpicked.current = pressed ? chip.id : null;
              row.onToggle(chip.id);
            }}
          >
            <span className="truncate">{chip.label}</span>
            {chip.closed && <span className="text-xs opacity-70">{CLOSED_TAG_TEXT}</span>}
          </Button>
        );
      })}
      {shown.length < row.chips.length && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-auto min-h-8 max-w-full min-w-0 shrink rounded-full wrap-anywhere whitespace-normal"
          onClick={showAll}
        >
          {showAllCategoriesText(row.chips.length)}
        </Button>
      )}
    </div>
  );
}

/** The Account chips, then the Category chips; none chosen counts everything, and every row narrows by them. */
export function SummaryChips({
  accounts,
  categories,
}: {
  accounts: ChipRow<AccountId>;
  categories: ChipRow<CategoryId>;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Chips name={ACCOUNTS_TEXT} allLabel={ALL_ACCOUNTS_TEXT} row={accounts} />
      <Chips name={CATEGORIES_GROUP_TEXT} allLabel={ALL_CATEGORIES_TEXT} row={categories} />
    </div>
  );
}
