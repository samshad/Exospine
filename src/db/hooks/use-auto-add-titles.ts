import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { getAutoAddTitles, setAutoAddTitlesStatement } from '../repositories/settings-repository';
import { saveKeys } from '../save/save-keys';
import { queryKeys } from './query-keys';
import { useSettingRead, useSettingWrite } from './setting-hooks';

/** "Automatically Add Titles": on until the person turns it off. */
export function useAutoAddTitles(): UseQueryResult<boolean> {
  return useSettingRead(queryKeys.autoAddTitles, getAutoAddTitles);
}

export function useSetAutoAddTitles(): UseMutationResult<void, DbError, boolean> {
  return useSettingWrite(
    saveKeys.autoAddTitles,
    setAutoAddTitlesStatement,
    queryKeys.autoAddTitles,
  );
}
