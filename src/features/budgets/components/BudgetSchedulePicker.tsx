import { EVERY_LABEL, REPEAT_PRESET_LABELS, UNIT_LABELS } from '@/shared/lib/repeat-texts';
import { CivilDateInput } from '@/components/domain';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { type RepeatUnit, type SchedulePreset } from '@/domain';
import { cn } from 'cn';

import type { BudgetEditorData } from '../model/budget-editor-data';

const PRESETS: readonly { value: SchedulePreset; label: string }[] = [
  { value: 'ongoing', label: 'Ongoing (no date limit)' },
  { value: 'monthly', label: REPEAT_PRESET_LABELS.monthly },
  { value: 'weekly', label: REPEAT_PRESET_LABELS.weekly },
  { value: 'every-2-weeks', label: REPEAT_PRESET_LABELS['every-2-weeks'] },
  { value: 'yearly', label: REPEAT_PRESET_LABELS.yearly },
  { value: 'one-time', label: 'One-time dates' },
  { value: 'custom-repeat', label: 'Custom repeat' },
];

const UNITS: readonly { value: RepeatUnit; label: string }[] = (
  ['daily', 'weekly', 'monthly', 'yearly'] as const
).map((value) => ({ value, label: UNIT_LABELS[value] }));

const LABEL = 'text-sm font-medium';
const DATE_FIELD = 'min-w-40 flex-1';

/** The Schedule field: preset pills, the Custom repeat "Every" row, then the date inputs. */
export function BudgetSchedulePicker({ data }: { data: BudgetEditorData }) {
  const { form, change } = data;
  const repeats = form.preset !== 'ongoing' && form.preset !== 'one-time';
  return (
    <fieldset className="space-y-2">
      <legend className={LABEL}>Schedule</legend>
      <div role="radiogroup" aria-label="Schedule" className="flex flex-wrap gap-2">
        {PRESETS.map((preset) => (
          <button
            key={preset.value}
            type="button"
            role="radio"
            aria-checked={form.preset === preset.value}
            className={cn(
              'rounded-full border px-3 py-1.5 text-sm',
              form.preset === preset.value
                ? 'border-primary bg-primary text-primary-foreground'
                : 'bg-muted',
            )}
            onClick={() => {
              data.pickPreset(preset.value);
            }}
          >
            {preset.label}
          </button>
        ))}
      </div>
      {form.preset === 'custom-repeat' && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-24 space-y-1.5">
            <label htmlFor="budget-repeat" className={LABEL}>
              {EVERY_LABEL}
            </label>
            <Input
              id="budget-repeat"
              inputMode="numeric"
              value={form.repeatText}
              onChange={(event) => {
                change({ repeatText: event.target.value });
              }}
            />
          </div>
          <SegmentedControl
            label="Repeat unit"
            options={UNITS}
            value={form.repeatUnit}
            onChange={(repeatUnit) => {
              change({ repeatUnit });
            }}
          />
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <CivilDateInput
          id="budget-start"
          className={DATE_FIELD}
          label={repeats ? 'First period starts' : 'Starts'}
          value={form.startDate}
          onChange={(date) => {
            if (date !== null) change({ startDate: date });
          }}
        />
        {form.preset !== 'ongoing' && (
          <CivilDateInput
            id="budget-end"
            className={DATE_FIELD}
            label="Ends"
            value={form.endDate}
            required={form.preset === 'one-time'}
            error={data.errors.endDate}
            onChange={(endDate) => {
              change({ endDate });
            }}
          />
        )}
      </div>
    </fieldset>
  );
}
