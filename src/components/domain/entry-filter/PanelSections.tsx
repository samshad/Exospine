import { CURRENCY_TEXT } from '@/shared/lib/common-texts';
import { toggled } from '@/shared/lib/list-sets';
import { Input } from '@/components/ui/input';
import {
  ENTRY_FILTER_TYPES,
  ENTRY_STATUS_LABELS,
  ENTRY_STATUSES,
  type CurrencyCode,
  type Direction,
  type EntryFilter,
  type EntryFilterType,
  type EntryStatus,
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

/** A checkbox list over fixed values and their words; a tick or untick hands back the new choice. */
function LabelledChoices<T extends string>({
  legend,
  values,
  labels,
  selected,
  onSelect,
}: {
  legend: string;
  values: readonly T[];
  labels: Readonly<Record<T, string>>;
  selected: readonly T[];
  onSelect: (selected: T[]) => void;
}) {
  return (
    <ChoiceList<T>
      legend={legend}
      options={values.map((value) => ({ value, label: labels[value] }))}
      selected={selected}
      onToggle={(value) => {
        onSelect(toggled(selected, value));
      }}
    />
  );
}

export function StatusSection<D extends Pick<EntryFilter, 'statuses'>>({
  draft,
  onDraft,
}: SectionProps<D>) {
  return (
    <PanelSection title="Paid status">
      <LabelledChoices<EntryStatus>
        legend="Paid status"
        values={ENTRY_STATUSES}
        labels={ENTRY_STATUS_LABELS}
        selected={draft.statuses}
        onSelect={(statuses) => {
          onDraft({ ...draft, statuses });
        }}
      />
      <p className="text-xs text-muted-foreground">With none ticked, only paid entries show.</p>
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
            <LabelledChoices<EntryFilterType>
              legend="Entry type"
              values={ENTRY_FILTER_TYPES}
              labels={TYPE_LABELS}
              selected={draft.types}
              onSelect={(types) => {
                onDraft({ ...draft, types });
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
