import { SelectField } from '@/components/domain';
import { SelectItem } from '@/components/ui/select';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useId } from 'react';

import {
  groupByOptions,
  type ReportViewsData,
  thenByOptions,
  VIEW_OPTIONS,
  viewHelp,
  withGroupBy,
} from '../model/report-view-options';
import { GROUP_BY_TEXT, THEN_BY_TEXT, VIEW_TEXT } from '../model/report-view-texts';

/** The View switch and, under it, one line on what the shown view does (rule 11). */
export function ReportViewSwitch({ views }: { views: ReportViewsData }) {
  const helpId = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1 max-[359px]:[&_[role=radio]]:basis-1/2 max-[359px]:[&_[role=radiogroup]]:w-full">
      <SegmentedControl
        label={VIEW_TEXT}
        options={VIEW_OPTIONS}
        value={views.shown}
        onChange={(view) => {
          views.onView({ ...views.settings, view });
        }}
        describedBy={helpId}
      />
      <p id={helpId} className="text-sm text-muted-foreground">
        {viewHelp(views.shown)}
      </p>
    </div>
  );
}

/** Breakdown's own controls: Group by and Then by side by side where there is room (rule 11). */
export function ReportViewControls({ views }: { views: ReportViewsData }) {
  if (views.shown !== 'breakdown') return null;
  const groups = groupByOptions(views.taxOn);
  const thens = thenByOptions(views.groupBy, views.taxOn);
  return (
    <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
      <SelectField
        label={GROUP_BY_TEXT}
        placeholder={GROUP_BY_TEXT}
        value={views.groupBy}
        onValueChange={(value) => {
          const next = groups.find((option) => option.value === value);
          if (next) views.onView(withGroupBy(views.settings, next.value));
        }}
      >
        {groups.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectField>
      <SelectField
        label={THEN_BY_TEXT}
        placeholder={THEN_BY_TEXT}
        value={views.thenBy}
        onValueChange={(value) => {
          const next = thens.find((option) => option.value === value);
          if (next) views.onView({ ...views.settings, thenBy: next.value });
        }}
      >
        {thens.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectField>
    </div>
  );
}
