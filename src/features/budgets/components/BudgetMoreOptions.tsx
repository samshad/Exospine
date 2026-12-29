import { ColourSwatches, MoreOptions, SwitchRow } from '@/components/domain';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SHOW_ON_OVERVIEW_TEXT } from '@/shared/lib/field-texts';

import type { BudgetEditorData } from '../model/budget-editor-data';
import { moreOptionsSummary, TRACKING_LOCK_TEXT } from '../model/budget-scope';

const TRACKING = [
  { value: 'automatic', label: 'Automatic' },
  { value: 'manual', label: 'Manual' },
] as const;

/** The folded "More options": Tracking mode, Accent color and Show on Overview. */
export function BudgetMoreOptions({ data }: { data: BudgetEditorData }) {
  const { form, change } = data;
  return (
    <MoreOptions id="budget-more-options" summary={moreOptionsSummary(form)}>
      <div className="space-y-1.5">
        <SegmentedControl
          label="Tracking mode"
          options={TRACKING}
          value={form.kind}
          disabled={data.editing}
          onChange={(kind) => {
            change({ kind });
          }}
        />
        {data.editing && <p className="text-xs text-muted-foreground">{TRACKING_LOCK_TEXT}</p>}
      </div>
      <div className="space-y-1.5">
        <span className="text-sm font-medium">Accent color</span>
        <ColourSwatches
          value={form.colour}
          disabled={data.saving}
          onChange={(colour) => {
            change({ colour });
          }}
        />
      </div>
      <SwitchRow
        id="budget-show-overview"
        label={SHOW_ON_OVERVIEW_TEXT}
        checked={form.isPinned}
        onChange={(isPinned) => {
          change({ isPinned });
        }}
      />
    </MoreOptions>
  );
}
