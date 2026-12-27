import { isRetryingSave, toastIfNotKept } from '@/shared/lib/retrying-save';
import { useState } from 'react';

import { CYCLE_SAVE_FAILED_TEXT } from './period-texts';

interface CycleDayPickInput {
  readonly cycleStartDay: number;
  /** Saves the start day; rejects when the write fails (a retrying save counts as kept). */
  readonly onCycleStartDay: (day: number) => Promise<unknown>;
  /** Runs at once with the tapped day, before the save settles. */
  readonly onPicked: (day: number) => void;
}

/**
 * The Cycle dialog's pick: the day just tapped counts until the read returns it (so a label never
 * shows the old Cycle), the save goes through `onCycleStartDay`, and a failed save toasts and resets.
 */
export function useCycleDayPick({ cycleStartDay, onCycleStartDay, onPicked }: CycleDayPickInput): {
  readonly cycleDay: number;
  readonly pickCycleDay: (day: number) => void;
} {
  const [pending, setPending] = useState<number | null>(null);
  if (pending !== null && pending === cycleStartDay) setPending(null);
  return {
    cycleDay: pending ?? cycleStartDay,
    pickCycleDay: (day) => {
      setPending(day);
      onPicked(day);
      onCycleStartDay(day).catch((error: unknown) => {
        toastIfNotKept(error, CYCLE_SAVE_FAILED_TEXT);
        if (!isRetryingSave(error)) setPending(null);
      });
    },
  };
}
