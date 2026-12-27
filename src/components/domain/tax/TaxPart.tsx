import {
  type CurrencyInfo,
  type EntryTaxState,
  entryTaxFigures,
  formatMoneyDisplay,
  type FormattingSettings,
  liveTaxRates,
  type MinorUnits,
  type NumberMarks,
  parseTaxRate,
  TAX_RATE_FIELD_LABEL,
  TAX_WORD,
  type TaxPick,
  type TaxRateRecord,
  taxWord,
  withPick,
} from '@/domain';

import { TaxRatePicker } from '../TaxRatePicker';
import { TextField } from '../TextField';
import { LINE, TaxAmountLine } from './TaxAmountLine';
import {
  NO_AMOUNT_TEXT,
  NO_RATE_HINT_TEXT,
  NO_TAX_APPLIED_TEXT,
  taxIncludedText,
  taxPreviewText,
} from './tax-texts';

const LABEL_ID = 'entry-tax-label';

interface TaxPartProps {
  slice: EntryTaxState;
  setSlice: (slice: EntryTaxState) => void;
  /** The pick the part shows (a start pick already settled). */
  pick: Exclude<TaxPick, { kind: 'start' }>;
  /** The amount the tax is part of; null while it does not read. */
  amount: MinorUnits | null;
  /** The tax is collected, not paid. */
  income: boolean;
  currency: CurrencyInfo;
  marks: NumberMarks;
  settings: FormattingSettings;
  rates: readonly TaxRateRecord[];
  errors: Readonly<{ taxRate?: string; taxAmount?: string }>;
}

/** Every line under the chips: nothing for a Custom % that is not yet a rate (story 53). */
function TaxLines(props: TaxPartProps) {
  const { slice, setSlice, pick, amount, income, currency, marks, settings, errors } = props;
  if (pick.kind === 'none') return <p className={LINE}>{NO_TAX_APPLIED_TEXT}</p>;
  if (pick.kind === 'custom' && !parseTaxRate(pick.rateText, marks).ok) return null;
  const figures = entryTaxFigures(pick, slice.handText, amount, currency, marks);
  const typed = slice.handText !== null;
  if (amount === null && !typed) return <p className={LINE}>{NO_AMOUNT_TEXT}</p>;
  const shown = figures.ok ? figures.value : null;
  const money = (minor: number) => formatMoneyDisplay(minor, currency, { settings });
  const word = taxWord(pick);
  return (
    <>
      <TaxAmountLine
        slice={slice}
        setSlice={setSlice}
        currency={currency}
        marks={marks}
        settings={settings}
        pick={pick}
        tax={shown === null ? null : shown.tax}
        error={errors.taxAmount ?? null}
      />
      {shown !== null && (
        <>
          <p className={LINE}>
            {taxPreviewText(word, money(shown.preTax), income, money(shown.tax))}
          </p>
          {shown.rate !== null && <p className={LINE}>{taxIncludedText(shown.rate, marks)}</p>}
        </>
      )}
    </>
  );
}

/** The tax part of a form (03 §2.3.2): the rate chips, the Custom % field and the figures. */
export function TaxPart(props: TaxPartProps) {
  const { slice, setSlice, pick, marks, rates, errors } = props;
  return (
    <div className="min-w-0 space-y-2">
      <span id={LABEL_ID} className="text-sm font-medium">
        {TAX_WORD}
      </span>
      <TaxRatePicker
        labelledBy={LABEL_ID}
        rates={rates}
        pick={pick}
        marks={marks}
        onPick={(next) => {
          setSlice(withPick(slice, next));
        }}
        onPressedTap={() => {
          // The start pick stays once tapped (ADR 0040); any other pick has nothing to pin.
          if (slice.pick.kind === 'start') setSlice({ ...slice, pick, touched: true });
        }}
      />
      {liveTaxRates(rates).length === 0 && <p className={LINE}>{NO_RATE_HINT_TEXT}</p>}
      {pick.kind === 'custom' && (
        <TextField
          id="entry-tax-rate"
          label={TAX_RATE_FIELD_LABEL}
          value={pick.rateText}
          error={errors.taxRate ?? null}
          inputMode="decimal"
          onChange={(rateText) => {
            // A typed tax stays when the rate is retyped (ADR 0039).
            setSlice({ ...slice, pick: { kind: 'custom', rateText }, touched: true });
          }}
        />
      )}
      <TaxLines {...props} />
    </div>
  );
}
