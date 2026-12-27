import { Button } from '@/components/ui/button';
import type { AccountId, CategoryId } from '@/domain';
import { ACCOUNTS_TEXT, ALL_CATEGORIES_TEXT } from '@/shared/lib/common-texts';

import type { ChipRow } from '../model/summary-data';
import { ALL_ACCOUNTS_TEXT, CATEGORIES_GROUP_TEXT, CLOSED_TAG_TEXT } from '../model/summary-texts';

/** A named row of chips: "All" first (pressed while none is chosen), then one chip per Account or Category. */
function Chips<Id extends string>({
  name,
  allLabel,
  row,
}: {
  name: string;
  allLabel: string;
  row: ChipRow<Id>;
}) {
  return (
    <div role="group" aria-label={name} className="flex flex-wrap gap-2">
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
      {row.chips.map((chip) => {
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
              row.onToggle(chip.id);
            }}
          >
            <span className="truncate">{chip.label}</span>
            {chip.closed && <span className="text-xs opacity-70">{CLOSED_TAG_TEXT}</span>}
          </Button>
        );
      })}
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
