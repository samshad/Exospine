import {
  type PeriodPickerState,
  usePeriodPicker,
} from '@/components/domain/period/use-period-picker';
import { useCycleStartDay, useSetCycleStartDay } from '@/db';
import { DEFAULT_CYCLE_START_DAY } from '@/domain';
import type { RefetchableQuery } from '@/shared/lib/load-status';

/** The read of the Cycle start day, as far as the page needs it. */
export interface CycleStartDayRead extends RefetchableQuery {
  readonly isPending: boolean;
}

/**
 * The period picker of Account details: its start-day read and write wired into the shared
 * picker. While the start day is unread the picker is built on the default day but never shown;
 * the page waits for `cycleQuery`.
 */
export function useAccountPeriod(search?: string): {
  picker: PeriodPickerState;
  cycleQuery: CycleStartDayRead;
} {
  const cycleQuery = useCycleStartDay();
  const setCycleStartDay = useSetCycleStartDay();
  const picker = usePeriodPicker({
    search,
    cycleStartDay: cycleQuery.data ?? DEFAULT_CYCLE_START_DAY,
    onCycleStartDay: setCycleStartDay.mutateAsync,
  });
  return { picker, cycleQuery };
}
