import { BookPicker, TouchedAmountField } from '@/components/domain';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { type CategoryKind, EXPENSE_TEXT, INCOME_TEXT } from '@/domain';

import type { BudgetEditorData } from '../model/budget-editor-data';

const SIDES: readonly { value: CategoryKind; label: string }[] = [
  { value: 'expense', label: EXPENSE_TEXT },
  { value: 'income', label: INCOME_TEXT },
];

/** Name, Side, Amount and Book of the Budget editor. */
export function BudgetBasicsFields({ data }: { data: BudgetEditorData }) {
  const { form, change, errors, currency } = data;
  return (
    <>
      <div className="space-y-1.5">
        <label htmlFor="budget-name" className="text-sm font-medium">
          Budget name
        </label>
        <Input
          id="budget-name"
          autoFocus
          autoCapitalize="words"
          maxLength={100}
          placeholder="e.g. Groceries"
          value={form.name}
          aria-invalid={errors.name === undefined ? undefined : true}
          aria-describedby={errors.name === undefined ? undefined : 'budget-name-error'}
          onChange={(event) => {
            change({ name: event.target.value });
          }}
          onBlur={() => {
            data.touch('name');
          }}
        />
        {errors.name !== undefined && (
          <p id="budget-name-error" className="text-sm text-destructive">
            {errors.name}
          </p>
        )}
      </div>
      {currency !== null && (
        <TouchedAmountField
          id="budget-amount"
          value={form.amountText}
          currency={currency}
          error={errors.amount}
          onChange={(amountText) => {
            change({ amountText });
          }}
          onTouch={() => {
            data.touch('amount');
          }}
        />
      )}
      <SegmentedControl
        label="Side"
        options={SIDES}
        value={form.side}
        onChange={(side) => {
          change({ side });
        }}
      />
      <BookPicker
        books={data.books}
        value={form.bookId}
        onChange={(bookId) => {
          change({ bookId });
        }}
      />
    </>
  );
}
