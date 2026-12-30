/**
 * Plan §2 "Money-write cases" on two Devices: real startup, real Auto-pay and save hooks, one fake
 * Drive. The test file fakes `Date` only, so that `quiet()` keeps the real timers.
 *
 *   const pair = await twoDevices(world, [entryStatement(...)]);  // on 2026-12-01, both synced
 *   goOffline(pair);  setClock('2026-12-12');  await start(pair.phone);  // Reload and Auto-pay
 *   await comeOnline(pair.phone, pair.laptop);                    // in this order
 *   await expectStored(world, pair, expected);                    // both Devices and both files
 *   await expectSettled(world, pair, expected, day);              // and a sync and a Reload later
 */
import { act, renderHook } from '@testing-library/react';
import { expect, vi } from 'vitest';

import type { CivilDate, Entry, EntryId, MinorUnits } from '@/domain';

import { useAutoPayRun } from '../../hooks/use-auto-pay-run';
import { useDeleteEntry } from '../../hooks/use-delete-writes';
import { useSaveEntry } from '../../hooks/use-entries';
import { createEntryStatement, getEntry } from '../../repositories/entries-repository';
import type { Statement } from '../../client/db-client';
import type { EntryEditFields } from '../../repositories/entry-columns';
import { wrapperFor } from '../../testing/query-wrapper';
import { bill } from '../schedule-fixtures';
import { holdings, uploaded } from './sync-data';
import type { Device, World } from './sync-devices';

export interface Pair {
  phone: Device;
  laptop: Device;
}

/** A waiting monthly Subscription of $45.00 (Auto-pay pays it by default), with the id `bill`. */
export const subscription = (dueOn: string, over: Partial<Entry> = {}) =>
  bill('bill', dueOn, {
    scheduleKind: 'subscription',
    seriesOn: dueOn as CivilDate,
    amount: 4500 as MinorUnits,
    ...over,
  });

export const billOf = (dueOn: string) => createEntryStatement(subscription(dueOn));

/** Both orders of coming online. */
export const ORDERS: readonly Order[] = [
  ['phone', 'laptop'],
  ['laptop', 'phone'],
];

export type Order = readonly [keyof Pair, keyof Pair];

/** 11:00 in Halifax, the device zone of the tests. */
export const setClock = (day: string, time = '15:00') => {
  vi.setSystemTime(new Date(`${day}T${time}:00Z`));
};

/** Both Devices hold `seed`, and both files are in Drive. */
export async function twoDevices(
  world: World,
  seed: readonly Statement[],
  day = '2026-12-01',
): Promise<Pair> {
  setClock(day);
  const phone = await world.device({ seed });
  const laptop = await world.device();
  await world.settle();
  return { phone, laptop };
}

export function goOffline({ phone, laptop }: Pair) {
  phone.net.setOffline(true);
  laptop.net.setOffline(true);
}

/** Each comes online and checks, in this order; then every one checks once more. */
export async function comeOnline(first: Device, second: Device) {
  for (const each of [first, second]) {
    each.net.setOffline(false);
    await each.check();
  }
  for (const each of [first, second, first, second]) await each.check();
}

export async function withHook<Hook, Output>(
  device: Device,
  hook: () => Hook,
  work: (current: Hook) => Promise<Output>,
): Promise<Output> {
  const rendered = renderHook(hook, {
    wrapper: wrapperFor(device.database, device.queryClient),
  });
  let output: Output | undefined;
  await act(async () => {
    output = await work(rendered.result.current);
  });
  rendered.unmount();
  await device.quiet();
  return output as Output;
}

/** The real Auto-pay run; gives how many it paid. */
export const autoPay = async (device: Device, today: string) =>
  (await withHook(device, useAutoPayRun, (run) => run.mutateAsync({ today: today as CivilDate })))
    .paid;

/** Opens the app again on `today`: a Reload, then the open-time Auto-pay run. */
export async function start(device: Device, today: string) {
  await device.restart();
  return autoPay(device, today);
}

async function stored(device: Device, id: string): Promise<Entry> {
  const entry = await getEntry(device.database.client, id as EntryId);
  if (!entry) throw new Error(`no entry ${id}`);
  return entry;
}

/** A person's edit through the Entry save hook, stamped now. */
export async function editBill(device: Device, id: string, change: Partial<Entry>) {
  const before = await stored(device, id);
  const fields = Object.keys(change) as unknown as EntryEditFields;
  await withHook(device, useSaveEntry, (save) =>
    save.mutateAsync({
      entry: { ...before, ...change, updatedAt: Date.now() as Entry['updatedAt'] },
      learned: null,
      next: [],
      isNew: false,
      fields,
      seen: before.updatedAt,
    }),
  );
}

/** A person's delete through the delete hook, into Recently Deleted. */
export async function deleteBill(device: Device, id: string) {
  const entry = await stored(device, id);
  await withHook(device, useDeleteEntry, (remove) =>
    remove.mutateAsync({ entry, categoryName: null }),
  );
}

export interface Expected {
  /** `line` of every stored Entry, sorted by id. */
  rows: readonly string[];
  /** Ids of the Entries with a Delete Marker, sorted. */
  gone: readonly string[];
  /** How many groups lie in Recently Deleted. */
  binned?: number;
  /** How an Entry is written in `rows`; `line` when absent. */
  line?: (row: Row) => string;
}

export type Row = Record<string, unknown>;

/** Nothing for the monthly rule that every seeded bill has; else `every <n> <unit>`. */
export const rule = (row: Row) =>
  row.repeat_every === 1 && row.repeat_unit === 'monthly'
    ? []
    : ['every', row.repeat_every, row.repeat_unit];

const dated = (row: Row) =>
  [row.id, row.status, row.due_on, row.occurred_on, row.amount]
    .concat(row.repeat_end_on ? ['until', row.repeat_end_on] : [])
    .concat(rule(row));

/** As `line`, with the Account and direction always written: for the halves of a Transfer. */
export const accountLine = (row: Row) =>
  [...dated(row), row.account_id, row.direction].map(String).join(' ');

/**
 * `id status due paid-on cents`, and `until <day>` for an end date. A repeat rule that is not
 * monthly, and an Account and direction that are not Cash going out, are written too.
 */
export const line = (row: Row) =>
  row.account_id === 'default' && row.direction === 'outflow'
    ? dated(row).map(String).join(' ')
    : accountLine(row);

const lines = (rows: readonly unknown[], written = line) => (rows as Row[]).map(written).sort();

const goneIds = (markers: readonly unknown[]) =>
  [
    ...new Set(
      (markers as Row[])
        .filter((marker) => marker.table_name === 'entries')
        .map((marker) => String(marker.row_id)),
    ),
  ].sort();

/** Both Devices and both Device files hold exactly this; the two Devices are equal whole. */
export async function expectStored(world: World, pair: Pair, expected: Expected) {
  const want = {
    rows: [...expected.rows].sort(),
    gone: [...expected.gone].sort(),
    binned: expected.binned ?? 0,
  };
  for (const [name, device] of Object.entries(pair) as [string, Device][]) {
    const local = {
      rows: lines(await device.query('SELECT * FROM entries'), expected.line),
      gone: goneIds(await device.query('SELECT * FROM delete_markers')),
      binned: (await device.query('SELECT * FROM recently_deleted')).length,
    };
    expect(local, `${name} stored`).toEqual(want);
    const file = await uploaded(world.drive, device);
    const inDrive = {
      rows: lines(file.entries, expected.line),
      gone: goneIds(file.delete_markers),
      binned: file.recently_deleted.length,
    };
    expect(inDrive, `${name} file`).toEqual(want);
  }
  expect(await holdings(pair.laptop)).toEqual(await holdings(pair.phone));
}

/** As `expectStored`, and one more sync and one Reload with its Auto-pay change nothing. */
export async function expectSettled(world: World, pair: Pair, expected: Expected, today: string) {
  await expectStored(world, pair, expected);
  const before = await holdings(pair.phone);
  await world.settle();
  await expectStored(world, pair, expected);
  expect(await start(pair.phone, today)).toBe(0);
  expect(await start(pair.laptop, today)).toBe(0);
  await world.settle();
  await expectStored(world, pair, expected);
  expect(await holdings(pair.phone)).toEqual(before);
}
