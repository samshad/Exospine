/**
 * Literal money for the rows of task 4: each Entry has its own amount, in cents, so that an
 * altered or swapped amount shows on a Device, in its file and in a Safety Backup.
 */
import { expect } from 'vitest';

import type { MinorUnits } from '@/domain';

import type { FakeDrive } from '../../testing/fake-drive';
import { dataOf, deviceFiles, entries, entryStatement, ownFileName } from './sync-data';
import type { Device } from './sync-devices';
import { safetyFiles } from './sync-scenarios';

export const AMOUNTS = {
  old: 1200,
  later: 4500,
  mine: 725,
  one: 100,
  two: 250,
  three: 975,
} as const;
export type Named = keyof typeof AMOUNTS;

export const paid = (id: Named) =>
  entryStatement(id, 1000, { amount: AMOUNTS[id] as number as MinorUnits });

/** `id title amount` of each row, in the order of the ids. */
export const lines = (rows: readonly { id: string; title: unknown; amount: unknown }[]) =>
  rows.map((row) => `${row.id} ${String(row.title)} ${String(row.amount)}`).sort();

export const literal = (ids: readonly Named[]) =>
  lines(ids.map((id) => ({ id, title: id, amount: AMOUNTS[id] })));

export const heldMoney = async (device: Device) => lines(await entries(device));

export async function filedMoney(drive: FakeDrive, device: Device) {
  const name = await ownFileName(device);
  const found = deviceFiles(drive).filter((file) => file.name === name);
  expect(found).toHaveLength(1);
  return lines(dataOf(found[0]?.text ?? '').entries);
}

/** Every Device and its file hold exactly these, and Drive has no other Device file. */
export async function everywhere(
  drive: FakeDrive,
  devices: readonly Device[],
  ids: readonly Named[],
) {
  for (const each of devices) {
    expect(await heldMoney(each)).toEqual(literal(ids));
    expect(await filedMoney(drive, each)).toEqual(literal(ids));
  }
  expect(deviceFiles(drive)).toHaveLength(devices.length);
}

export type Reason = 'replace' | 'take-over' | 'restore' | 'brake' | 'clear';

/** The money in each Safety Backup made for `reason`. */
export const copiesFor = (drive: FakeDrive, reason: Reason) =>
  safetyFiles(drive)
    .filter((file) => file.properties.reason === reason)
    .map((file) => lines(dataOf(file.text).entries));

/** A marker from before any Device joins, so that the rows do not start at epoch 0. */
export const startAtEpoch = (drive: FakeDrive, epoch: number) => {
  drive.seed('v1-epoch.json', JSON.stringify({ epoch, restoreId: 'r0', erasedEpoch: 0 }));
};
