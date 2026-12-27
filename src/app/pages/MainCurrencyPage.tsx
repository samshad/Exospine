import { CurrencyPicker, ISO_CURRENCIES } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { useConfirmMainCurrency } from '@/db';
import { type CurrencyCode, type CurrencyInfo } from '@/domain';
import { useMemo, useState } from 'react';

import { guessDeviceCurrency } from './main-currency/device-currency';

/** The device currency first when there is one, then the rest A to Z. */
function deviceFirst(device: CurrencyCode | null): readonly CurrencyInfo[] {
  if (device === null) return ISO_CURRENCIES;
  const first = ISO_CURRENCIES.filter((c) => c.code === device);
  return [...first, ...ISO_CURRENCIES.filter((c) => c.code !== device)];
}

/** Full page, no bars: the last first-run step. Nothing is saved until Confirm. */
export function MainCurrencyPage() {
  const [device] = useState<CurrencyCode | null>(
    () => guessDeviceCurrency(navigator.languages) ?? null,
  );
  const [chosen, setChosen] = useState<CurrencyCode | null>(device);
  const currencies = useMemo(() => deviceFirst(device), [device]);
  const confirm = useConfirmMainCurrency();

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-6 p-6">
      <h1 className="text-3xl font-bold">Choose your Main Currency</h1>
      <p>
        Your Overview shows this currency first. Nothing is converted: Accounts and entries keep
        their own currencies. Your first Account starts in it too, and you can change it later in
        Settings.
      </p>
      <p className="text-sm text-muted-foreground">
        You will start with a &ldquo;Cash&rdquo; Account that you can rename.
      </p>
      <CurrencyPicker currencies={currencies} value={chosen} onChange={setChosen} />
      {confirm.isError && (
        <p role="alert" className="text-sm text-destructive">
          Could not save. Please try again.
        </p>
      )}
      <div>
        <Button
          type="button"
          size="lg"
          disabled={chosen === null || confirm.isPending}
          onClick={() => {
            if (chosen !== null) confirm.mutate(chosen);
          }}
        >
          Confirm
        </Button>
      </div>
    </main>
  );
}
