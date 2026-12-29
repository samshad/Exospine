import {
  CivilDateInput,
  ColourSwatches,
  DateField,
  MoreOptions,
  SwitchRow,
} from '@/components/domain';
import { IconPicker } from '@/components/domain/IconPicker';

import type { LoanEditorData } from '../model/loan-editor';
import {
  COLOUR_LABEL,
  SHOW_ON_OVERVIEW_LABEL,
  START_DATE_LABEL,
  START_GONE_TEXT,
  TARGET_DATE_LABEL,
} from '../model/loan-messages';

/** The folded "More options": Start date, Target date (Flexible), Icon, Colour, Show on Overview. */
export function LoanMoreOptions({ data }: { data: LoanEditorData }) {
  const { form, change, errors } = data;
  return (
    <MoreOptions id="loan-more-options">
      <DateField
        label={START_DATE_LABEL}
        value={form.startDate}
        today={data.today}
        error={errors.start ?? null}
        disabled={data.startGone}
        onChange={(startDate) => {
          change({ startDate });
        }}
      />
      {data.startGone && <p className="text-sm text-muted-foreground">{START_GONE_TEXT}</p>}
      {form.planKind === 'flexible' && (
        <CivilDateInput
          id="loan-target-date"
          label={TARGET_DATE_LABEL}
          value={form.targetDate}
          error={errors.date}
          onChange={(targetDate) => {
            change({ targetDate });
          }}
        />
      )}
      <IconPicker
        value={form.icon}
        onChoose={(icon) => {
          change({ icon: icon === form.icon ? null : icon });
        }}
      />
      <div className="space-y-1.5">
        <span className="text-sm font-medium">{COLOUR_LABEL}</span>
        <ColourSwatches
          value={form.colour}
          disabled={data.saving}
          onChange={(colour) => {
            change({ colour });
          }}
        />
      </div>
      <SwitchRow
        id="loan-show-overview"
        label={SHOW_ON_OVERVIEW_LABEL}
        checked={form.isPinned}
        onChange={(isPinned) => {
          change({ isPinned });
        }}
      />
    </MoreOptions>
  );
}
