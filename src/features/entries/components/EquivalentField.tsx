import { CurrencyPicker } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  type CurrencyCode,
  EMPTY_EQUIVALENT,
  type EquivalentDraft,
  type CurrencyInfo,
  equivalentCurrencies,
  withoutSignJoiner,
} from '@/domain';

interface EquivalentFieldProps {
  value: EquivalentDraft;
  onChange: (value: EquivalentDraft) => void;
  /** The Entry's own currency, which the Equivalent can never be. */
  entryCurrency: CurrencyInfo;
  /** Every currency in picker order; the Entry's own is left out here. */
  choices: readonly CurrencyInfo[];
  /** The Main Currency, named in the label until another currency is chosen. */
  mainCurrency: CurrencyCode;
  error?: string;
}

/** "[CUR] Equivalent (optional)": what the Entry was worth in another currency. */
export function EquivalentField({
  value,
  onChange,
  entryCurrency,
  choices,
  mainCurrency,
  error,
}: EquivalentFieldProps) {
  const offered = new Set(
    equivalentCurrencies(
      choices.map((currency) => currency.code),
      entryCurrency.code,
    ),
  );
  const currencies = choices.filter((currency) => offered.has(currency.code));
  const errorId = 'entry-equivalent-error';
  const isEmpty = value.amountText === '' && value.currency === null;
  return (
    <fieldset className="space-y-2" data-field="equivalent">
      <legend className="text-sm font-medium">
        {value.currency ?? mainCurrency} Equivalent (optional)
      </legend>
      <div className="flex items-center gap-2">
        <Input
          id="entry-equivalent-amount"
          inputMode="decimal"
          aria-label="Equivalent amount"
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={error === undefined ? undefined : errorId}
          value={value.amountText}
          onChange={(event) => {
            const amountText = withoutSignJoiner(event.target.value);
            // Typing an amount with no currency picked takes the Main Currency named in the label.
            const currency =
              value.currency === null && amountText.trim() !== '' && offered.has(mainCurrency)
                ? mainCurrency
                : value.currency;
            onChange({ ...value, amountText, currency });
          }}
        />
        <span className="font-mono text-sm text-muted-foreground">{value.currency ?? ''}</span>
        {!isEmpty && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onChange(EMPTY_EQUIVALENT);
            }}
          >
            Clear
          </Button>
        )}
      </div>
      <CurrencyPicker
        currencies={currencies}
        value={value.currency}
        onChange={(currency) => {
          onChange({ ...value, currency });
        }}
      />
      {error !== undefined && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}
