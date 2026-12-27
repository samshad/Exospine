import {
  AmountInput,
  DateField,
  MoneyAmount,
  totalAmountText,
  UnsavedLine,
  useFormatting,
} from '@/components/domain';
import { isLongAmount } from '@/components/domain/long-amount';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { withoutSignJoiner } from '@/domain';
import { CORRECTION_WAITS_TEXT } from '@/shared/lib/correction-text';
import { cn } from 'cn';

import { NEGATIVE_SWITCH_LABEL } from '../model/account-messages';
import type { CorrectBalanceData } from '../model/correct-balance-data';

function CorrectBalanceForm({ data }: { data: CorrectBalanceData }) {
  const { registry, settings, findCurrency } = useFormatting();
  const { form, errors } = data;
  const found = registry.find(data.currency);
  if (!found.ok) return null;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        data.submit();
      }}
    >
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">{data.balanceLabel}</p>
        {data.balanceOnDate !== null && (
          <MoneyAmount
            value={data.balanceOnDate}
            currency={data.currency}
            className={cn(
              'text-3xl font-semibold',
              isLongAmount(
                totalAmountText(data.balanceOnDate, findCurrency(data.currency), { settings }),
                30,
              ) && 'max-sm:text-lg',
            )}
          />
        )}
      </div>
      <AmountInput
        id="counted-balance"
        label="Counted balance"
        allowZero
        value={form.text}
        onChange={(text) => {
          data.change({ text });
        }}
        currency={found.value}
        {...(errors.counted === undefined ? {} : { error: errors.counted })}
      />
      <div className="flex items-center gap-2">
        <Switch
          id="counted-negative"
          checked={data.negative}
          onCheckedChange={(negative) => {
            data.change({ negative });
          }}
        />
        <label htmlFor="counted-negative" className="text-sm font-medium">
          {NEGATIVE_SWITCH_LABEL}
        </label>
      </div>
      <div className="flex flex-col gap-1" aria-live="polite">
        <p className="text-sm font-medium">Difference</p>
        {data.difference === null ? (
          <p className="text-lg text-muted-foreground">&mdash;</p>
        ) : (
          <MoneyAmount
            value={data.difference}
            currency={data.currency}
            plusSign
            className="text-lg font-semibold"
          />
        )}
      </div>
      <div className="space-y-1.5">
        <label htmlFor="correction-title" className="text-sm font-medium">
          Title (optional)
        </label>
        <Input
          id="correction-title"
          maxLength={500}
          autoComplete="off"
          value={form.title}
          onChange={(event) => {
            data.change({ title: withoutSignJoiner(event.target.value) });
          }}
        />
      </div>
      <DateField
        value={form.date}
        today={data.today}
        onChange={(date) => {
          data.change({ date });
        }}
        error={errors.date ?? null}
      />
      {data.saveError !== null && (
        <p role="alert" className="text-sm text-destructive">
          {data.saveError}
        </p>
      )}
      {/* The dialog covers the save banner on a phone, so it says itself why the button is off. */}
      <div role="status" className="text-sm text-warning empty:hidden">
        {data.waiting === 'retrying' && <UnsavedLine count={data.unsavedCount} />}
        {data.waiting === 'saving' && CORRECTION_WAITS_TEXT}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={data.cancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={!data.canSave}>
          Correct balance
        </Button>
      </DialogFooter>
    </form>
  );
}

/** "Correct balance": counted balance, the difference and the button that records it. */
export function CorrectBalanceView({ data }: { data: CorrectBalanceData }) {
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) data.cancel();
      }}
    >
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Correct balance</DialogTitle>
          <DialogDescription>{data.accountName}</DialogDescription>
        </DialogHeader>
        <CorrectBalanceForm data={data} />
      </DialogContent>
    </Dialog>
  );
}
