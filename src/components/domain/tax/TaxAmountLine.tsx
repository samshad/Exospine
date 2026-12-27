import {
  type CurrencyInfo,
  type EntryTaxState,
  formatAmount,
  formatMoneyDisplay,
  type FormattingSettings,
  type MinorUnits,
  type NumberMarks,
  type TaxPick,
  taxWord,
  withCalculated,
  withHandText,
} from '@/domain';

import { Button } from '../../ui/button';
import { AmountInput } from '../AmountInput';
import {
  TAX_AMOUNT_CHANGED_TEXT,
  taxAmountLabel,
  taxEditText,
  taxTotalText,
  USE_CALCULATED_TEXT,
} from './tax-texts';

export const LINE = 'text-sm break-words min-w-0';

interface TaxAmountLineProps {
  slice: EntryTaxState;
  setSlice: (slice: EntryTaxState) => void;
  currency: CurrencyInfo;
  marks: NumberMarks;
  settings: FormattingSettings;
  /** The pick the part shows (a start pick already settled). */
  pick: Exclude<TaxPick, { kind: 'start' }>;
  /** The worked-out tax while it reads; null when the typed text does not. */
  tax: MinorUnits | null;
  error: string | null;
}

/**
 * The tax line (ADR 0039): the calculated total with "Edit [word]", or the typed tax field with
 * "Use calculated" and the note that the amount changed.
 */
export function TaxAmountLine({
  slice,
  setSlice,
  currency,
  marks,
  settings,
  pick,
  tax,
  error,
}: TaxAmountLineProps) {
  const word = taxWord(pick);
  if (slice.handText === null) {
    if (tax === null) return null;
    return (
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <p className={LINE}>
          {taxTotalText(word, formatMoneyDisplay(tax, currency, { settings }))}
        </p>
        {(pick.kind === 'rate' || pick.kind === 'custom') && (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto max-w-full min-w-0 shrink p-0 text-left wrap-anywhere whitespace-normal"
            onClick={() => {
              setSlice(withHandText(slice, pick, formatAmount(tax, currency, marks)));
            }}
          >
            {taxEditText(word)}
          </Button>
        )}
      </div>
    );
  }
  return (
    <div className="min-w-0 space-y-1.5">
      <AmountInput
        id="entry-tax-amount"
        label={taxAmountLabel(word)}
        value={slice.handText}
        currency={currency}
        marks={marks}
        allowZero
        onChange={(text) => {
          setSlice(withHandText(slice, pick, text));
        }}
        {...(error === null ? {} : { error })}
      />
      {slice.amountChanged && <p className={LINE}>{TAX_AMOUNT_CHANGED_TEXT}</p>}
      {pick.kind !== 'hand-only' && (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-auto min-w-0 p-0 whitespace-normal"
          onClick={() => {
            setSlice(withCalculated(slice, pick));
          }}
        >
          {USE_CALCULATED_TEXT}
        </Button>
      )}
    </div>
  );
}
