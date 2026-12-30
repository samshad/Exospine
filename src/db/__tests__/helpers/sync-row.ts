/** How one row of the table of plan §10 is described, and the checks that every row shares. */
import { expect } from 'vitest';

import { getSyncState } from '../../repositories/sync-state-repository';
import { dataOf, deviceFiles, entries, holdings, uploaded } from './sync-data';
import type { Device, World } from './sync-devices';
import { deviceEpochs, epochMarker, safetyFiles } from './sync-scenarios';

export type Side = 'a' | 'b';
export type Pair = Record<Side, Device>;
/** Entry id (also its title) to amount in cents: all the Entries a Device or a file holds. */
export type Items = Readonly<Record<string, number>>;

export interface Row {
  setUp(world: World): Promise<Pair>;
  /** What happens, in order; both Devices may act. A Device that runs by itself `connect`s. */
  act: readonly { on: Side; run: (device: Device) => Promise<unknown> }[];
  /** The Device whose requests and writes are cut. */
  faulted: Side;
  before: Record<Side, Items>;
  after: Record<Side, Items>;
  /** Open on the faulted Device before the action, and again after a cut that changed nothing. */
  question: 'join-choice' | 'brake' | null;
  /** The epoch after the action, of the marker, the files and the Devices; 0: no marker. */
  epoch: number;
  /** The Safety Backups the action must leave: each holds what Device `of` held before. */
  safety: readonly { reason: string; of: Side }[];
  /** How many Drive requests and database writes the faulted Device makes. */
  steps: { requests: number; writes: number };
  /** The Devices that have a file in Drive at the end; both when not said. */
  files?: readonly Side[];
  /** True when the two Devices do not end with the same data, as after an Erase All Data. */
  devicesMayDiffer?: boolean;
  /** What else must hold at the end. */
  done?(world: World, pair: Pair): void | Promise<void>;
  /** The epoch each Device stores, where it is not `epoch`: a cleared Device stores none. */
  places?: Record<Side, number>;
  /** True when after the restart nothing happened and, with no question, the person presses again. */
  again?(device: Device): Promise<boolean>;
  /** One cut (`step` from 0) that the runner leaves out: it has a test of its own. */
  apart?: { fault: string; step: number };
  /**
   * In place of the shared end checks, where a cut may rightly end in another way. They are all
   * skipped, so `after`, `safety`, `epoch`, `files` and `places` prove nothing at the end of a row
   * with `end`: it must assert what matters itself.
   */
  end?(world: World, pair: Pair): Promise<void>;
}

const SIDES = ['a', 'b'] as const;

const listed = (items: Items) =>
  Object.keys(items)
    .sort()
    .map((id) => ({ id, title: id, amount: items[id] }));

const inFile = (text: string) =>
  dataOf(text)
    .entries.map(({ id, title, amount }) => ({ id, title, amount }))
    .sort((one, other) => one.id.localeCompare(other.id));

export async function expectItems(device: Device, items: Items, at?: string) {
  expect(await entries(device), at).toEqual(listed(items));
}

export async function storedPlace(device: Device) {
  const { client } = device.database;
  return {
    epoch: Number((await getSyncState(client, 'epoch')) ?? 0),
    restoreId: await getSyncState(client, 'restoreId'),
  };
}

/** A Device that holds the row's epoch holds the `restoreId` of the marker of that epoch too. */
export async function expectPlace(world: World, device: Device, epoch: number, at?: string) {
  const stored = await storedPlace(device);
  expect(stored.epoch, at).toBe(epoch);
  const marker = epochMarker(world.drive)[0];
  if (marker?.epoch === epoch) expect(stored.restoreId, at).toBe(marker.restoreId);
}

function expectCopies(world: World, row: Row, old: ReadonlySet<string>) {
  const made = safetyFiles(world.drive).filter((file) => !old.has(file.id));
  const reasons = new Set(made.map((file) => file.properties.reason));
  expect([...reasons].sort()).toEqual(row.safety.map((one) => one.reason).sort());
  for (const { reason, of } of row.safety) {
    for (const file of made.filter((one) => one.properties.reason === reason)) {
      expect(inFile(file.text)).toEqual(listed(row.before[of]));
    }
  }
}

/** The end of a row: both Devices, their files, the marker, the Safety Backups made since. */
export async function expectEnd(world: World, row: Row, pair: Pair, old: ReadonlySet<string>) {
  const files = row.files ?? SIDES;
  // One file for each of these Devices, and no other.
  expect(deviceFiles(world.drive)).toHaveLength(files.length);
  for (const side of files) {
    const file = (await uploaded(world.drive, pair[side])).entries;
    expect(
      file.map(({ id, title, amount }) => [id, title, amount]).sort(),
      `the file of ${side}`,
    ).toEqual(listed(row.after[side]).map(({ id, title, amount }) => [id, title, amount]));
  }
  for (const side of SIDES) {
    await expectItems(pair[side], row.after[side]);
    await expectPlace(world, pair[side], row.places?.[side] ?? row.epoch);
  }
  // Every column of every synced table, Delete Markers and Recently Deleted included.
  if (!row.devicesMayDiffer) expect(await holdings(pair.a)).toEqual(await holdings(pair.b));
  const marker = epochMarker(world.drive);
  expect(marker.map((one) => one.epoch)).toEqual(row.epoch === 0 ? [] : [row.epoch]);
  for (const place of deviceEpochs(world.drive)) {
    expect(Number(place.epoch)).toBe(row.epoch);
    if (row.epoch > 0) expect(place.restoreId).toBe(marker[0]?.restoreId);
  }
  expectCopies(world, row, old);
  await row.done?.(world, pair);
}
