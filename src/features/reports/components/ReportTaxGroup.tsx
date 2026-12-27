import { PanelSection } from '@/components/domain/entry-filter/ChoiceList';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Input } from '@/components/ui/input';
import {
  type NumberMarks,
  parseTaxRate,
  type ReportFilter,
  type ReportTaxChoice,
  TAX_WORD,
  taxRateRangeText,
} from '@/domain';
import { useId } from 'react';

import {
  RATE_FIELD_TEXT,
  RATE_HINT_TEXT,
  TAX_ANY_TEXT,
  TAX_RATE_CHOICE_TEXT,
  TAX_WITH_TEXT,
  TAX_WITHOUT_TEXT,
} from '../model/custom-report-texts';

const OPTIONS: readonly { value: ReportTaxChoice['kind']; label: string }[] = [
  { value: 'any', label: TAX_ANY_TEXT },
  { value: 'with', label: TAX_WITH_TEXT },
  { value: 'without', label: TAX_WITHOUT_TEXT },
  { value: 'rate', label: TAX_RATE_CHOICE_TEXT },
];

/** The Tax group (story 39): any, with, without, or one typed rate; shown only while Tax is on. */
export function ReportTaxGroup({
  filter,
  onFilter,
  marks,
}: {
  filter: ReportFilter;
  onFilter: (next: ReportFilter) => void;
  marks: NumberMarks;
}) {
  const id = useId();
  const { tax } = filter;
  const unreadable =
    tax.kind === 'rate' && tax.rateText.trim() !== '' && !parseTaxRate(tax.rateText, marks).ok;
  return (
    <PanelSection title={TAX_WORD}>
      <SegmentedControl<ReportTaxChoice['kind']>
        label={TAX_WORD}
        options={OPTIONS}
        value={tax.kind}
        onChange={(kind) => {
          onFilter({ ...filter, tax: kind === 'rate' ? { kind, rateText: '' } : { kind } });
        }}
      />
      {tax.kind === 'rate' && (
        <div className="grid content-start gap-1.5">
          <label htmlFor={id} className="text-sm">
            {RATE_FIELD_TEXT}
          </label>
          <Input
            id={id}
            inputMode="decimal"
            aria-invalid={unreadable}
            aria-describedby={unreadable ? `${id}-hint ${id}-error` : `${id}-hint`}
            value={tax.rateText}
            onChange={(event) => {
              onFilter({ ...filter, tax: { kind: 'rate', rateText: event.target.value } });
            }}
          />
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">
            {RATE_HINT_TEXT}
          </p>
          {unreadable && (
            <p id={`${id}-error`} className="text-xs text-destructive">
              {taxRateRangeText(marks)}
            </p>
          )}
        </div>
      )}
    </PanelSection>
  );
}
