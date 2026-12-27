import { EVERY_LABEL, UNIT_LABEL, UNIT_LABELS } from '@/shared/lib/repeat-texts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { DateField } from '@/components/domain';
import { type RepeatUnit, type ScheduleChoice, schedulePreviewText, upcomingDate } from '@/domain';
import { useState } from 'react';

import {
  coreDate,
  everyOf,
  isSeries,
  SHOWN_CHOICES,
  type ScheduleSlice,
} from '../../model/sections/schedule';
import {
  CLEAR_END_DATE_TEXT,
  END_DATE_LABEL,
  endsText,
  NO_END_DATE_TEXT,
  SCHEDULE_CHOICE_LABELS,
  SCHEDULE_LABEL,
} from '../../model/sections/schedule-texts';
import type { SectionViewProps } from './section-view';

const UNITS: readonly RepeatUnit[] = ['daily', 'weekly', 'monthly', 'yearly'];

/** The Schedule control and, for a Series, its repeat, end date and preview (03 §2.3.2). */
export function ScheduleSection(props: SectionViewProps<ScheduleSlice>) {
  const { slice, errors, core, view, ctx } = props;
  const [pickingEnd, setPickingEnd] = useState(false);
  if (slice.shown === 'hidden' || (ctx.loanKind ?? null) !== null) return null;
  const date = coreDate(core);
  const readOnly = view.editable.size === 0;
  const series = isSeries(slice.choice);
  const every = everyOf(slice, date);
  const error = errors.schedule;
  const choose = (choice: ScheduleChoice) => {
    props.setSlice({ ...slice, choice });
    if (choice === 'upcoming') props.setDate(upcomingDate(date, ctx.today));
  };
  return (
    <div id="entry-schedule" tabIndex={-1} className="space-y-3 outline-none">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{SCHEDULE_LABEL}</span>
        <SegmentedControl
          label={SCHEDULE_LABEL}
          options={SHOWN_CHOICES[slice.shown].map((value) => ({
            value,
            label: SCHEDULE_CHOICE_LABELS[value],
          }))}
          value={slice.choice}
          onChange={choose}
          disabled={readOnly}
        />
      </div>
      {series && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="entry-schedule-every" className="text-sm font-medium">
              {EVERY_LABEL}
            </label>
            <Input
              id="entry-schedule-every"
              inputMode="numeric"
              value={slice.everyText}
              disabled={readOnly}
              aria-invalid={error === undefined ? undefined : true}
              onChange={(event) => {
                props.setSlice({ ...slice, everyText: event.target.value });
              }}
              className="w-20"
            />
            <SegmentedControl
              label={UNIT_LABEL}
              options={UNITS.map((value) => ({ value, label: UNIT_LABELS[value] }))}
              value={slice.unit}
              onChange={(unit) => {
                props.setSlice({ ...slice, unit });
              }}
              disabled={readOnly}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={readOnly}
              aria-expanded={pickingEnd}
              onClick={() => {
                setPickingEnd(!pickingEnd);
              }}
            >
              {slice.endOn === null ? NO_END_DATE_TEXT : endsText(slice.endOn)}
            </Button>
            {slice.endOn !== null && (
              <Button
                type="button"
                variant="ghost"
                disabled={readOnly}
                onClick={() => {
                  props.setSlice({ ...slice, endOn: null });
                  setPickingEnd(false);
                }}
              >
                {CLEAR_END_DATE_TEXT}
              </Button>
            )}
          </div>
          {pickingEnd && (
            <DateField
              label={END_DATE_LABEL}
              value={slice.endOn ?? date}
              today={ctx.today}
              onChange={(endOn) => {
                props.setSlice({ ...slice, endOn });
              }}
            />
          )}
          {every !== null && (
            <p className="text-sm text-muted-foreground">
              {schedulePreviewText({ every, unit: slice.unit, from: date, endOn: slice.endOn })}
            </p>
          )}
        </div>
      )}
      {error !== undefined && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
