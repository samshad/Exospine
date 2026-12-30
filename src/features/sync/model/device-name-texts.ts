import { DEVICE_NAME_MAX, type DeviceNameFault } from '@/domain/sync/device-name';

export const DEVICE_NAME_FAULT_TEXT: Record<DeviceNameFault, string> = {
  empty: 'Enter a name for this device.',
  'too-long': `Use ${String(DEVICE_NAME_MAX)} characters or fewer.`,
};
