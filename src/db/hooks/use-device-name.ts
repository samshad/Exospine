import type { Result } from '@/domain/result';
import { type DeviceNameFault, firstDeviceName, parseDeviceName } from '@/domain/sync/device-name';

import { useDevicePreference, useSetDevicePreference } from './use-device-preference';

export interface DeviceName {
  /** Undefined while it loads; the browser's name until one is stored. */
  readonly name: string | undefined;
  /** Saves a clean name and answers it; a fault saves nothing. Resolves once the write is saved. */
  readonly save: (typed: string) => Promise<Result<string, DeviceNameFault>>;
}

export function useDeviceName(): DeviceName {
  const stored = useDevicePreference('syncDeviceName').data;
  const set = useSetDevicePreference();
  return {
    name: stored === null ? firstDeviceName(navigator.userAgent) : stored,
    async save(typed) {
      const parsed = parseDeviceName(typed);
      if (parsed.ok) await set.mutateAsync({ key: 'syncDeviceName', value: parsed.value });
      return parsed;
    },
  };
}
