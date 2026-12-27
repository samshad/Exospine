import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { getCycleStartDay, setCycleStartDayStatement } from '../repositories/settings-repository';
import { saveKeys } from '../save/save-keys';
import { queryKeys } from './query-keys';
import { useSettingRead, useSettingWrite } from './setting-hooks';

/** The one app-wide Cycle start day (1 to 31); day 1 until one is chosen. */
export function useCycleStartDay(): UseQueryResult<number> {
  return useSettingRead(queryKeys.cycleStartDay, getCycleStartDay);
}

/** Saves the start day at once and refreshes the read, so the next screen sees it. */
export function useSetCycleStartDay(): UseMutationResult<void, DbError | RangeError, number> {
  return useSettingWrite(
    saveKeys.cycleStartDay,
    setCycleStartDayStatement,
    queryKeys.cycleStartDay,
  );
}
