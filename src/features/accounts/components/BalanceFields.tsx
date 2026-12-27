import { AmountInput, DateField, useFormatting } from '@/components/domain';
import { Switch } from '@/components/ui/switch';
import { parseCurrencyCode } from '@/domain';

import type { AccountEditorData } from '../model/account-editor-data';
import { NEGATIVE_SWITCH_LABEL } from '../model/account-messages';
import { isNegative } from '../model/starting-balance';

const LABEL = 'text-sm font-medium';

/** Adding only: what the Account holds now, its sign and the date it was counted. */
export function BalanceFields({ data }: { data: AccountEditorData }) {
  const { registry } = useFormatting();
  const { form, errors, change } = data;
  const code = parseCurrencyCode(form.currency);
  const info = code.ok ? registry.find(code.value) : null;
  return (
    <div className="flex flex-col gap-4">
      {info?.ok === true && (
        <AmountInput
          id="account-balance"
          label="Current balance (optional)"
          allowZero
          value={form.balanceText}
          onChange={(balanceText) => {
            change({ balanceText });
          }}
          currency={info.value}
          {...(errors.balance === undefined ? {} : { error: errors.balance })}
        />
      )}
      <div className="flex items-center gap-2">
        <Switch
          id="account-negative"
          checked={isNegative(form)}
          onCheckedChange={(checked) => {
            change({ negative: checked });
          }}
        />
        <label htmlFor="account-negative" className={LABEL}>
          {NEGATIVE_SWITCH_LABEL}
        </label>
      </div>
      <DateField
        label="As of"
        value={form.asOf}
        today={data.today}
        onChange={(asOf) => {
          change({ asOf });
        }}
        error={errors.asOf ?? null}
      />
    </div>
  );
}
