import type { AutoPaySettings } from '@/domain';
import { useQuery } from '@tanstack/react-query';

import {
  getAutoPaySettings,
  setAutoPaySettingStatement,
} from '../repositories/settings-repository';
import { saveKeys } from '../save/save-keys';
import { useDatabase } from './database-context';
import { usePlannedWrite, voidWrite } from './planned-write';
import { queryKeys } from './query-keys';

export interface AutoPaySettingInput {
  readonly key: keyof AutoPaySettings;
  readonly value: boolean;
}

/** The four Scheduled-entries switches, each at its default until changed. */
export function useAutoPaySettings() {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.autoPaySettings,
    queryFn: () => getAutoPaySettings(client),
  });
}

/** Turns one switch on or off; the new value reaches the other tabs with the next sync. */
export function useSetAutoPaySetting() {
  return usePlannedWrite(
    ({ key, value }: AutoPaySettingInput, now) =>
      voidWrite(saveKeys.autoPaySetting(key), [setAutoPaySettingStatement(key, value, now)]),
    [queryKeys.autoPaySettings],
  );
}
