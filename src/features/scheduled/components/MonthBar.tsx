import { MonthStepper } from '@/components/domain/MonthStepper';
import { Button } from '@/components/ui/button';
import type { CivilDate, CurrencyCode } from '@/domain';

const HINT_TEXT = 'Tap a day to inspect · double-tap to add';

interface MonthBarProps {
  month: CivilDate;
  chips: readonly CurrencyCode[];
  currency: CurrencyCode | null;
  onPrevious: () => void;
  onNext: () => void;
  onToday: () => void;
  onPickMonth: (month: CivilDate) => void;
  onCurrency: (currency: CurrencyCode) => void;
}

/** The month row: the month stepper, Today, the currency chips and the hint. */
export function MonthBar({
  month,
  chips,
  currency,
  onPrevious,
  onNext,
  onToday,
  onPickMonth,
  onCurrency,
}: MonthBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <MonthStepper
        month={month}
        onPrevious={onPrevious}
        onNext={onNext}
        onPickMonth={onPickMonth}
      />
      <Button type="button" variant="outline" onClick={onToday}>
        Today
      </Button>
      {chips.length > 0 && (
        <div className="flex basis-full flex-wrap gap-1 sm:basis-auto">
          {chips.map((code) => (
            <Button
              key={code}
              type="button"
              size="sm"
              variant={code === currency ? 'default' : 'outline'}
              aria-pressed={code === currency}
              onClick={() => {
                onCurrency(code);
              }}
            >
              {code}
            </Button>
          ))}
        </div>
      )}
      <p className="text-sm text-muted-foreground">{HINT_TEXT}</p>
    </div>
  );
}
