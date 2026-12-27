import { useAutoPaySettings, useSetAutoPaySetting } from '@/db';
import { DEFAULT_AUTO_PAY_SETTINGS } from '@/domain';
import { useEffect, useState } from 'react';

import {
  type ScheduledSettingKey,
  type ScheduledSettingsState,
  visibleScheduledRows,
} from '../model/scheduled-settings';

const SAVED_FLASH_MS = 1500;

/** The "Saved" flash of a Settings switch row: which row just saved, cleared after 1.5 s. */
export function useSavedFlash<K>(): readonly [K | null, (key: K) => void] {
  const [savedKey, setSavedKey] = useState<K | null>(null);

  useEffect(() => {
    if (savedKey === null) return;
    const timer = setTimeout(() => {
      setSavedKey(null);
    }, SAVED_FLASH_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [savedKey]);

  return [savedKey, setSavedKey];
}

/** Container hook for the "Scheduled entries" rows: reads, saves and the "Saved" flash. */
export function useScheduledSettings(): ScheduledSettingsState {
  const query = useAutoPaySettings();
  const mutation = useSetAutoPaySetting();
  const [savedKey, flashSaved] = useSavedFlash<ScheduledSettingKey>();

  const values = query.data ?? DEFAULT_AUTO_PAY_SETTINGS;

  return {
    rows: visibleScheduledRows(values),
    values,
    isPending: query.isPending || mutation.isPending,
    savedKey,
    onToggle: (key: ScheduledSettingKey, value: boolean) => {
      if (mutation.isPending) return;
      void mutation.mutateAsync({ key, value }).then(() => {
        flashSaved(key);
      });
    },
  };
}
