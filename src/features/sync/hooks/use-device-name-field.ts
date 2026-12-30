import { useDeviceName } from '@/db';
import type { DeviceNameFault } from '@/domain/sync/device-name';
import { useWriteOnce } from '@/shared/hooks/use-write-once';
import { useState } from 'react';

import { DEVICE_NAME_FAULT_TEXT } from '../model/device-name-texts';

export interface DeviceNameField {
  readonly value: string;
  readonly error: string | null;
  readonly busy: boolean;
  /** Nothing to save until the stored name is read. */
  readonly loading: boolean;
  readonly onChange: (value: string) => void;
  readonly onSave: () => void;
}

/** Container hook for the Device name: what was typed wins over what is stored until saved. */
export function useDeviceNameField(): DeviceNameField {
  const { name, save } = useDeviceName();
  const [typed, setTyped] = useState<string | null>(null);
  const [fault, setFault] = useState<DeviceNameFault | null>(null);
  const [busy, setBusy] = useState(false);
  const once = useWriteOnce();
  const value = typed ?? name ?? '';
  const loading = typed === null && name === undefined;

  const send = async () => {
    setBusy(true);
    try {
      const saved = await save(value);
      if (!saved.ok) {
        setFault(saved.error);
        return;
      }
      // What was typed on while it was saved stays.
      setTyped((now) => (now === value ? null : now));
    } catch {
      // The app's own banners say that a change is not saved; the typed name stays.
    } finally {
      setBusy(false);
    }
  };

  return {
    value,
    error: fault === null ? null : DEVICE_NAME_FAULT_TEXT[fault],
    busy,
    loading,
    onChange: (next) => {
      setTyped(next);
      setFault(null);
    },
    onSave: () => {
      if (!loading) void once(send);
    },
  };
}
