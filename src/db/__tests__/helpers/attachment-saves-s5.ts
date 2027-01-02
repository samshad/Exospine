/**
 * What the tests of the order of saves (M5.5 QA3 S5) share: short Entries, a late link that storage
 * keeps, a write that is held under way, and the stored money in any order.
 */
import { waitFor } from '@testing-library/react';
import { expect } from 'vitest';

import type { Entry, EntryId, MinorUnits } from '@/domain';

import { openSaves, type Saves } from './attachment-saves';
import { groceries, money, NEIGHBOUR } from './attachment-saves-rows';

/** Storage refuses the link of an Attachment only. */
export const LINK = /entry_attachments/i;
/** Storage refuses every write of an Entry, an Account or a link. */
export const EVERYTHING = /entries|entry_attachments|accounts/i;

export const entry = (id: string, amount: number, over: Partial<Entry> = {}): Entry =>
  groceries({ id: id as EntryId, title: id, amount: amount as MinorUnits, ...over });

/** How `money` writes `entry(id, amount)`. */
export const paid = (id: string, amount: number) =>
  `${id} posted ${String(amount)} outflow default 2026-12-05 -`;

/** Every stored Entry, sorted. */
export const stored = async (app: Saves) => (await money(app.device)).sort();
export const withNeighbour = (...rows: string[]) => [...rows, NEIGHBOUR].sort();

/** Long enough for a link that may go: the twin without anything in its way lands well within it. */
export const pause = () => new Promise((resolve) => setTimeout(resolve, 400));

/** Saves `row` while its file is still going up; `finish` lets the file arrive. */
export async function savedBeforeUpload(app: Saves, row: Entry, name: string) {
  const finish = app.drive.hold('upload');
  const { id } = app.pick(name);
  await waitFor(() => {
    expect(app.stateOf(id)).toBe('sending');
  });
  expect(await app.saveNew(row, { add: [id] })).toBeNull();
  return { id, finish };
}

/**
 * Entry "late" of 9.00 is stored, its file is up, and storage refuses the link: one kept save.
 * `refusing` changes what storage refuses from now on; `null` for nothing.
 */
export async function keptLateLink(app: Saves) {
  const { finish } = await savedBeforeUpload(app, entry('late', 900), 'late.png');
  let lift = app.device.disk.refuseWrites(LINK);
  finish();
  await waitFor(() => {
    expect(app.unsaved()).toBe(1);
  });
  return (matching: RegExp | null) => {
    lift();
    lift = matching ? app.device.disk.refuseWrites(matching) : () => undefined;
  };
}

/** The next write that matches stays under way until the returned function runs. */
export function holdWrite(app: Saves, matching: RegExp) {
  let open: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  app.device.disk.meanwhile(matching, () => gate);
  return open;
}

export { openSaves };
