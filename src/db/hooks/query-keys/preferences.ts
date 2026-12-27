import type { DevicePreferenceKey } from '../../repositories/device-preferences-repository';

export const preferenceKeys = {
  devicePreference: (key: DevicePreferenceKey) => ['device-preference', key] as const,
};
