import type { FormattingSettings } from '@/domain';
import { useQuery, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import {
  getFormattingSettings,
  setFormattingSettingsStatements,
} from '../repositories/settings-repository';
import { saveKeys } from '../save/save-keys';
import { useDatabase } from './database-context';
import { usePlannedWrite, voidWrite } from './planned-write';
import { queryKeys } from './query-keys';

/** Reads formatting & regional preferences from `synced_settings`. */
export function useFormattingSettings(): UseQueryResult<FormattingSettings> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.formattingSettings,
    queryFn: () => getFormattingSettings(client),
  });
}

/** Updates one or more formatting & regional preferences in `synced_settings`. */
export function useUpdateFormattingSettings(): UseMutationResult<
  void,
  DbError,
  Partial<FormattingSettings>
> {
  return usePlannedWrite(
    (patch, now) =>
      voidWrite(
        saveKeys.formatting(
          Object.entries<unknown>(patch)
            .filter(([, value]) => value !== undefined)
            .map(([field]) => field),
        ),
        setFormattingSettingsStatements(patch, now),
      ),
    [queryKeys.formattingSettings, queryKeys.entries],
  );
}
