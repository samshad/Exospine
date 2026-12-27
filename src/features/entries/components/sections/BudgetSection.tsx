import { SelectField } from '@/components/domain';
import { SelectItem } from '@/components/ui/select';
import type { Budget } from '@/domain';

import { BUDGET_LABEL, EXCLUDE_LABEL, MANUAL_BUDGET_TEXT } from '../../model/budget-link-text';
import { type BudgetSlice, toggleExcluded } from '../../model/sections/budget';

/** The sentinel of the unlinked picker value (a select item cannot be empty). */
const UNLINKED = '__manual-budget__';

/** The Manual Budget picker and the Automatic Budgets this Entry can be kept out of (03 §2.3.2 row 13). */
export function BudgetSection({
  slice,
  manual,
  automatic,
  disabled,
  onChange,
}: {
  slice: BudgetSlice;
  manual: readonly Budget[];
  automatic: readonly Budget[];
  disabled: boolean;
  onChange: (slice: BudgetSlice) => void;
}) {
  return (
    <div id="entry-budget" tabIndex={-1} className="space-y-3 outline-none">
      {(manual.length > 0 || slice.manualBudgetId !== null) && (
        <SelectField
          label={BUDGET_LABEL}
          placeholder={MANUAL_BUDGET_TEXT}
          value={slice.manualBudgetId ?? UNLINKED}
          disabled={disabled}
          onValueChange={(value) => {
            onChange({
              ...slice,
              manualBudgetId: value === UNLINKED ? null : value,
              removed: false,
            });
          }}
        >
          <SelectItem value={UNLINKED}>{MANUAL_BUDGET_TEXT}</SelectItem>
          {manual.map((budget) => (
            <SelectItem key={budget.id} value={budget.id}>
              {budget.name}
            </SelectItem>
          ))}
        </SelectField>
      )}
      {automatic.length > 0 && (
        <fieldset disabled={disabled} className="m-0 min-w-0 space-y-1 border-0 p-0">
          <legend className="text-sm font-medium">{EXCLUDE_LABEL}</legend>
          {automatic.map((budget) => (
            <label key={budget.id} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 shrink-0"
                checked={slice.excludedBudgetIds.includes(budget.id)}
                onChange={() => {
                  onChange(toggleExcluded(slice, budget.id));
                }}
              />
              <span className="min-w-0 wrap-anywhere">{budget.name}</span>
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}
