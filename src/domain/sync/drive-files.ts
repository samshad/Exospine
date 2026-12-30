/**
 * The names and Drive properties of the files Sync keeps in the hidden app folder. A name that
 * reads as `null` is not ours: only Erase All Data touches such a file.
 */

import { todayIn, type UtcMillis } from '../dates/instant';

export type DriveName =
  | { readonly kind: 'device'; readonly deviceId: string }
  | { readonly kind: 'epoch' }
  | { readonly kind: 'removed'; readonly deviceId: string }
  | { readonly kind: 'safety-backup'; readonly takenAt: string; readonly id: string };

export const EPOCH_FILE_NAME = 'v1-epoch.json';

export const deviceFileName = (deviceId: string): string => `v1-device-${deviceId}.json`;

export const removedFileName = (deviceId: string): string => `v1-removed-${deviceId}.json`;

/** `at` in UTC as `20261229T101530Z`. */
export function safetyBackupFileName(at: UtcMillis, id: string): string {
  const day = todayIn(at, 'UTC').replaceAll('-', '');
  const second = Math.floor(at / 1000) % 86_400;
  const two = (part: number): string => String(part).padStart(2, '0');
  const time = [Math.floor(second / 3600), Math.floor(second / 60) % 60, second % 60].map(two);
  return `v1-backup-safety-${day}T${time.join('')}Z-${id}.json`;
}

const DEVICE = /^v1-device-([A-Za-z0-9_-]{1,64})\.json$/;
const REMOVED = /^v1-removed-([A-Za-z0-9_-]{1,64})\.json$/;
const SAFETY = /^v1-backup-safety-(\d{8}T\d{6}Z)-([A-Za-z0-9_-]{1,64})\.json$/;

export function readDriveName(name: string): DriveName | null {
  if (name === EPOCH_FILE_NAME) return { kind: 'epoch' };
  const device = DEVICE.exec(name)?.[1];
  if (device !== undefined) return { kind: 'device', deviceId: device };
  const removed = REMOVED.exec(name)?.[1];
  if (removed !== undefined) return { kind: 'removed', deviceId: removed };
  const [, takenAt, id] = SAFETY.exec(name) ?? [];
  return takenAt !== undefined && id !== undefined ? { kind: 'safety-backup', takenAt, id } : null;
}

/**
 * Oldest first: by creation time, then by file id, so that every Device picks the same one of
 * two. Plain text order, which no Device's language changes.
 */
export function byCreation(
  a: { readonly id: string; readonly createdTime: string },
  b: { readonly id: string; readonly createdTime: string },
): number {
  if (a.createdTime !== b.createdTime) return a.createdTime < b.createdTime ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Drive's limit for one property, key and value together, in UTF-8 bytes. */
const PROPERTY_BYTES = 124;

function utf8Bytes(character: string): number {
  const code = character.codePointAt(0) ?? 0;
  if (code < 0x80) return 1;
  if (code < 0x800) return 2;
  return code < 0x10000 ? 3 : 4;
}

/** `value` cut at a whole character so that it fits beside `key`. */
export function cutPropertyValue(key: string, value: string): string {
  let room = PROPERTY_BYTES - Array.from(key).reduce((sum, c) => sum + utf8Bytes(c), 0);
  let cut = '';
  for (const character of value) {
    room -= utf8Bytes(character);
    if (room < 0) break;
    cut += character;
  }
  return cut;
}

/** The highest number among migration ids (`NNNN-name`); 0 for none. */
export function schemaVersionOf(migrationIds: readonly string[]): number {
  return migrationIds.reduce((highest, id) => Math.max(highest, Number.parseInt(id, 10) || 0), 0);
}

export interface DeviceFileFacts {
  readonly formatVersion: number;
  readonly migrations: readonly string[];
  readonly deviceName: string;
  readonly epoch: number;
  /** Null before the first Restore or erase. */
  readonly restoreId: string | null;
}

/** The Drive properties of a Device file; `restoreId` is left out while there is none. */
export function deviceFileProperties(facts: DeviceFileFacts): Record<string, string> {
  return {
    formatVersion: String(facts.formatVersion),
    schemaVersion: String(schemaVersionOf(facts.migrations)),
    deviceName: cutPropertyValue('deviceName', facts.deviceName),
    epoch: String(facts.epoch),
    ...(facts.restoreId === null ? {} : { restoreId: facts.restoreId }),
  };
}
