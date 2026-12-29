import { CURRENCY_TEXT } from '@/shared/lib/common-texts';
import { toggled } from '@/shared/lib/list-sets';
import { Input } from '@/components/ui/input';
import {
  ENTRY_FILTER_TYPES,
  type CurrencyCode,
  type Direction,
  type EntryFilter,
  type EntryFilterType,
  type NumberMarks,
} from '@/domain';
import { useId } from 'react';

import { ChoiceList, PanelSection } from './ChoiceList';
import { DIRECTION_LABELS, MAXIMUM_TEXT, MINIMUM_TEXT, TYPE_LABELS } from './filter-chips';
import { amountProblemText, isAmountText, typedAmount } from './panel-draft';

const DIRECTION_OPTIONS: readonly { value: Direction; label: string }[] = [
  { value: 'inflow', label: DIRECTION_LABELS.inflow },
  { value: 'outflow', label: DIRECTION_LABELS.outflow },
];

/** What a panel section reads and writes: a draft holding the fields it needs (`D`) and its change. */
export interface SectionProps<D> {
  draft: D;
  onDraft: (draft: D) => void;
}

export function AmountSection<D extends Pick<EntryFilter, 'minAmount' | 'maxAmount'>>({
  draft,
  onDraft,
  marks,
  title = 'Amount',
}: SectionProps<D> & { marks: NumberMarks; title?: string }) {
  const minId = useId();
  const maxId = useId();
  const field = (
    id: string,
    label: string,
    placeholder: string,
    key: 'minAmount' | 'maxAmount',
  ) => {
    const invalid = !isAmountText(draft[key], marks);
    const problemId = `${id}-problem`;
    return (
      <div className="grid content-start gap-1.5">
        <label htmlFor={id} className="text-sm">
          {label}
        </label>
        <Input
          id={id}
          inputMode="decimal"
          placeholder={placeholder}
          aria-invalid={invalid}
          aria-describedby={invalid ? problemId : undefined}
          value={draft[key]}
          onChange={(event) => {
            onDraft({ ...draft, [key]: typedAmount(event.target.value, marks) });
          }}
        />
        {invalid ? (
          <p id={problemId} className="text-xs text-destructive">
            {amountProblemText(marks)}
          </p>
        ) : null}
      </div>
    );
  };
  return (
    <PanelSection title={title}>
      <div className="grid grid-cols-2 gap-3">
        {field(minId, MINIMUM_TEXT, `Lowest 0${marks.decimal}00`, 'minAmount')}
        {field(maxId, MAXIMUM_TEXT, `Highest 0${marks.decimal}00`, 'maxAmount')}
      </div>
    </PanelSection>
  );
}

export function KindSections({
  draft,
  onDraft,
  currencies,
  hideKinds = false,
}: SectionProps<EntryFilter> & {
  currencies: readonly CurrencyCode[];
  /** Leaves out Direction and Entry type. */
  hideKinds?: boolean;
}) {
  return (
    <>
      {!hideKinds && (
        <>
          <PanelSection title="Direction">
            <ChoiceList<Direction>
              legend="Direction"
              options={DIRECTION_OPTIONS}
              selected={draft.directions}
              onToggle={(d) => {
                onDraft({ ...draft, directions: toggled(draft.directions, d) });
              }}
            />
          </PanelSection>
          <PanelSection title="Entry type">
            <ChoiceList<EntryFilterType>
              legend="Entry type"
              options={ENTRY_FILTER_TYPES.map((value) => ({ value, label: TYPE_LABELS[value] }))}
              selected={draft.types}
              onToggle={(t) => {
                onDraft({ ...draft, types: toggled(draft.types, t) });
              }}
            />
          </PanelSection>
        </>
      )}
      <PanelSection title={CURRENCY_TEXT}>
        <ChoiceList<CurrencyCode>
          legend={CURRENCY_TEXT}
          options={currencies.map((c) => ({ value: c, label: c }))}
          selected={draft.currencies}
          onToggle={(c) => {
            onDraft({ ...draft, currencies: toggled(draft.currencies, c) });
          }}
        />
      </PanelSection>
    </>
  );
}
