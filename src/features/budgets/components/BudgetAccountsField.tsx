import { CheckRow } from '@/components/domain/CheckRow';
import { CURRENCY_TEXT } from '@/shared/lib/common-texts';
import { toggled } from '@/shared/lib/list-sets';
import { SegmentedControl } from '@/components/ui/segmented-control';

import type { BudgetEditorData } from '../model/budget-editor-data';
import { accountChoices, allAccountsText, CURRENCY_NOTE_TEXT } from '../model/budget-scope';

/** The currency pills and the Accounts the Budget counts (none picked means all of that currency). */
export function BudgetAccountsField({ data }: { data: BudgetEditorData }) {
  const { form, change } = data;
  const choices = accountChoices(data.accounts, form.currency, form.accountIds);
  return (
    <div className="space-y-2">
      <SegmentedControl
        label={CURRENCY_TEXT}
        options={data.currencies.map((code) => ({ value: code, label: code }))}
        value={form.currency}
        onChange={(currency) => {
          change({ currency });
        }}
      />
      {data.editing && data.currencyChanged && (
        <p className="text-sm text-muted-foreground">{CURRENCY_NOTE_TEXT}</p>
      )}
      {form.accountIds.length === 0 && (
        <p className="text-sm text-muted-foreground">{allAccountsText(form.currency)}</p>
      )}
      {choices.length > 0 && (
        <div className="rounded-md border px-3">
          {choices.map((account) => (
            <CheckRow
              key={account.id}
              id={`budget-account-${account.id}`}
              label={account.name}
              checked={form.accountIds.includes(account.id)}
              onToggle={() => {
                change({ accountIds: toggled(form.accountIds, account.id) });
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
