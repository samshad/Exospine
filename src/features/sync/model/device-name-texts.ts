import { DEVICE_NAME_MAX, type DeviceNameFault } from '@/domain/sync/device-name';

export const DEVICE_NAME_FAULT_TEXT: Record<DeviceNameFault, string> = {
  empty: 'Enter a name for this device.',
  'too-long': `Use ${String(DEVICE_NAME_MAX)} characters or fewer.`,
};

/** What the "Device name" form shows and does. */
export interface DeviceNameField {
  readonly value: string;
  readonly error: string | null;
  readonly busy: boolean;
  /** Nothing to save until the stored name is read. */
  readonly loading: boolean;
  readonly onChange: (value: string) => void;
  readonly onSave: () => void;
}
