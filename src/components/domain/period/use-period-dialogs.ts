import { type CivilDate, customPeriod, type Period } from '@/domain';
import { useState } from 'react';

import { useCycleDayPick } from './use-cycle-day-pick';

/** What `PeriodDialogs` shows and calls: the Cycle dialog and the date-range dialog. */
export interface PeriodDialogsState {
  /** The Cycle start day the Cycle dialog shows pressed (a day just tapped counts at once). */
  readonly cycleDay: number;
  readonly cycleOpen: boolean;
  readonly onCycleOpen: (open: boolean) => void;
  readonly onCycleDay: (day: number) => void;
  readonly rangeOpen: boolean;
  /** The range the Custom dialog opens with. */
  readonly rangeFrom: CivilDate;
  readonly rangeTo: CivilDate;
  readonly onRangeOpen: (open: boolean) => void;
  readonly onRange: (from: CivilDate | null, to: CivilDate | null) => void;
}

interface PeriodDialogsInput {
  readonly cycleStartDay: number;
  readonly onCycleStartDay: (day: number) => Promise<unknown>;
  /** Runs when a Cycle day is tapped, after the dialog closes and before the save settles. */
  readonly onCyclePicked: (day: number) => void;
}

/** Applies a picked range to `apply` when both dates are set and in order. */
export function applyRange(
  from: CivilDate | null,
  to: CivilDate | null,
  apply: (range: Period) => void,
): void {
  const range = from === null || to === null ? null : customPeriod(from, to);
  if (range !== null) apply(range);
}

/** The open flags of both dialogs and the Cycle-day pick; the caller adds the range and its apply. */
export function usePeriodDialogs({
  cycleStartDay,
  onCycleStartDay,
  onCyclePicked,
}: PeriodDialogsInput): Pick<
  PeriodDialogsState,
  'cycleDay' | 'cycleOpen' | 'onCycleOpen' | 'onCycleDay' | 'rangeOpen' | 'onRangeOpen'
> {
  const [cycleOpen, onCycleOpen] = useState(false);
  const [rangeOpen, onRangeOpen] = useState(false);
  const { cycleDay, pickCycleDay } = useCycleDayPick({
    cycleStartDay,
    onCycleStartDay,
    onPicked: (day) => {
      onCycleOpen(false);
      onCyclePicked(day);
    },
  });
  return { cycleDay, cycleOpen, onCycleOpen, onCycleDay: pickCycleDay, rangeOpen, onRangeOpen };
}
