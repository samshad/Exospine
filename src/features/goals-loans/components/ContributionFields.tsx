import {
  AccountPicker,
  CategoryPicker,
  DateField,
  SelectField,
  TouchedAmountField,
} from '@/components/domain';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SelectItem } from '@/components/ui/select';
import {
  type CurrencyCode,
  INCOME_TEXT,
  NO_CATEGORY_HELP,
  TRANSFER_FROM_TEXT,
  TRANSFER_TEXT,
  TRANSFER_TO_TEXT,
} from '@/domain';
import { ACCOUNT_TEXT } from '@/shared/lib/common-texts';
import { REPEAT_PRESET_LABELS } from '@/shared/lib/repeat-texts';

import {
  type ContributionData,
  type ContributionMode,
  type ContributionWork,
  countFieldText,
  type RepeatChoice,
} from '../model/contribution-form';
import {
  GOAL_ALREADY_REACHED_TEXT,
  NO_INCOME_CATEGORY_TEXT,
  noOpenAccountText,
  pickTwoAccountsText,
  RECURRING_CONTRIBUTION_TEXT,
} from '../model/goal-text';

const MODES: readonly { value: ContributionMode; label: string }[] = [
  { value: 'transfer', label: TRANSFER_TEXT },
  { value: 'income', label: INCOME_TEXT },
];
const REPEATS: readonly { value: RepeatChoice; label: string }[] = [
  { value: 'weekly', label: REPEAT_PRESET_LABELS.weekly },
  { value: 'every-2-weeks', label: REPEAT_PRESET_LABELS['every-2-weeks'] },
  { value: 'monthly', label: REPEAT_PRESET_LABELS.monthly },
  { value: 'yearly', label: REPEAT_PRESET_LABELS.yearly },
];
const WORKS: readonly { value: ContributionWork; label: string }[] = [
  { value: 'amount', label: 'Amount per contribution' },
  { value: 'split', label: "Split what's left" },
];
const NOTE = 'text-sm text-muted-foreground';
const FULL_WIDTH = '[&>[role=radiogroup]]:flex';

/** The Recurring contribution form: Transfer or Income, the Accounts, and how the series is worked out. */
export function ContributionFields({
  data,
  currency,
}: {
  data: ContributionData;
  currency: CurrencyCode;
}) {
  const { form, view, change } = data;
  if (view === null) return null;
  const none = view.offered.length === 0;
  const transfer = form.mode === 'transfer';
  return (
    <div className="flex flex-col gap-4">
      {data.note !== null && <p className={NOTE}>{data.note}</p>}
      {data.reached && <p className={NOTE}>{GOAL_ALREADY_REACHED_TEXT}</p>}
      <div className={FULL_WIDTH}>
        <SegmentedControl
          label={RECURRING_CONTRIBUTION_TEXT}
          options={MODES}
          value={form.mode}
          onChange={(mode) => {
            change({ mode });
          }}
        />
      </div>
      <fieldset disabled={none} className="flex min-w-0 flex-col gap-4">
        <AccountPicker
          label={transfer ? TRANSFER_FROM_TEXT : ACCOUNT_TEXT}
          accounts={view.offered}
          currency={currency}
          value={view.from?.id ?? null}
          onChange={(fromId) => {
            change({ fromId });
          }}
        />
        {transfer && (
          <div className="flex flex-col gap-1.5">
            <AccountPicker
              label={TRANSFER_TO_TEXT}
              accounts={view.targets}
              value={view.to?.id ?? null}
              onChange={(toId) => {
                change({ toId });
              }}
            />
            {view.offered.length === 1 && <p className={NOTE}>{pickTwoAccountsText(currency)}</p>}
          </div>
        )}
        {!transfer &&
          (view.incomeCategories.length === 0 ? (
            <p className={NOTE}>{NO_INCOME_CATEGORY_TEXT}</p>
          ) : (
            <CategoryPicker
              categories={view.incomeCategories}
              kind="income"
              value={view.categoryId}
              help={NO_CATEGORY_HELP}
              level="main"
              onChange={(categoryId) => {
                change({ categoryId });
              }}
            />
          ))}
      </fieldset>
      {none && <p className={NOTE}>{noOpenAccountText(currency)}</p>}
      <SelectField
        label="Repeats"
        placeholder="Repeats"
        value={form.repeat}
        onValueChange={(repeat) => {
          const chosen = REPEATS.find((option) => option.value === repeat);
          if (chosen) change({ repeat: chosen.value });
        }}
      >
        {REPEATS.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectField>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Work it out from</span>
        <div className={FULL_WIDTH}>
          <SegmentedControl
            label="Work it out from"
            options={WORKS}
            value={form.work}
            onChange={(work) => {
              change({ work });
            }}
          />
        </div>
      </div>
      {form.work === 'amount' ? (
        <TouchedAmountField
          id="contribution-amount"
          label="Amount per contribution"
          currency={data.info}
          value={form.amountText}
          onChange={(amountText) => {
            change({ amountText });
          }}
        />
      ) : (
        <div className="space-y-1.5">
          <label htmlFor="contribution-count" className="text-sm font-medium">
            Number of contributions
          </label>
          <Input
            id="contribution-count"
            inputMode="numeric"
            autoComplete="off"
            value={form.countText}
            onChange={(event) => {
              change({ countText: countFieldText(event.target.value) });
            }}
          />
        </div>
      )}
      <DateField
        label="First contribution"
        value={form.firstOn}
        today={data.today}
        onChange={(firstOn) => {
          change({ firstOn });
        }}
      />
    </div>
  );
}
