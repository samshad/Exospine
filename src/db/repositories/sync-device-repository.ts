/**
 * The Device's own part of Sync: the Account Tie, the Device id and the Device name, all in
 * `device_preferences`, so they never go into a Backup and go with Clear This Device.
 */
import type { AccountTie, StoredTie } from '@/domain/sync/account-tie';
import { firstDeviceName } from '@/domain/sync/device-name';
import { isRecord, isText } from '@/shared/lib/json-guards';
import { newId } from '@/shared/lib/new-id';

import type { ReadClient, Statement } from '../client/db-client';
import {
  addDevicePreferenceStatement,
  listDevicePreferences,
  setDevicePreferenceStatement,
} from './device-preferences-repository';

export interface SyncDevice {
  readonly tie: StoredTie;
  readonly deviceId: string | null;
  readonly name: string | null;
}

/** A stored text that cannot be read is `unreadable`, never "no tie". */
export function readAccountTie(stored: string | null): StoredTie {
  if (stored === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    return 'unreadable';
  }
  if (!isRecord(value)) return 'unreadable';
  const { accountId, email } = value;
  return isText(accountId) && accountId !== '' && isText(email)
    ? { accountId, email }
    : 'unreadable';
}

export async function readSyncDevice(client: ReadClient): Promise<SyncDevice> {
  const stored = await listDevicePreferences(client);
  return {
    tie: readAccountTie(stored.get('syncTie') ?? null),
    deviceId: stored.get('syncDeviceId') ?? null,
    name: stored.get('syncDeviceName') ?? null,
  };
}

export function setSyncTieStatement({ accountId, email }: AccountTie): Statement {
  return setDevicePreferenceStatement('syncTie', JSON.stringify({ accountId, email }));
}

/**
 * This Device's id and name, made now where none is stored, with the statements that store them
 * inside the caller's write. A stored id or name is never replaced.
 */
export function planSyncDevice(stored: SyncDevice, userAgent: string) {
  const deviceId = stored.deviceId ?? newId();
  const name = stored.name ?? firstDeviceName(userAgent);
  const statements: readonly Statement[] = [
    addDevicePreferenceStatement('syncDeviceId', deviceId),
    addDevicePreferenceStatement('syncDeviceName', name),
  ];
  return { deviceId, name, statements };
}
