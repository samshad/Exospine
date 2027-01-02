/** The three saves of a Transfer with Attachments: new, edited, and switched from an Entry. */
import { expect } from 'vitest';

import { type Entry, type EntryId, standardToTransfer, utcMillis } from '@/domain';

import { getTransferHalves } from '../../repositories/entries-repository';
import type { EntryEditFields } from '../../repositories/entry-columns';
import { createEntryStatement } from '../../repositories/entries-repository';
import { createTransferStatements } from '../../repositories/transfer-statements';
import { openSaves, type Saves } from './attachment-saves';
import { links, NEIGHBOUR_LINK } from './attachment-saves-rows';
import { CASH, oldReceipt, shown, TO_SAVINGS, transferHalves } from './attachment-saves-s2';
import type { World } from './sync-devices';

const SWITCHED: EntryEditFields = ['accountId', 'categoryId', 'kind', 'transferGroup'];

/** A new Transfer of $45.00 from Cash to Savings. */
export const createTransfer = (app: Saves, add: string[]) =>
  app.saveTransfer({
    kind: 'create',
    halves: transferHalves(),
    next: [],
    attachments: { add, remove: [] },
  });

/** The stored Transfer with the receipt `gone` on one half and `kept` on the other. */
export const openTransfer = (world: World, goneOn: string, keptOn: string) =>
  openSaves(world, {
    seed: [
      ...createTransferStatements(transferHalves()),
      oldReceipt('gone', goneOn),
      oldReceipt('kept', keptOn),
    ],
  });

/** Changes the amount of both halves to $50.00, adds the photo and removes `gone`. */
export async function editTransfer(app: Saves, photo: string) {
  const [out, into] = await getTransferHalves(app.device.database.client, 'g1');
  if (!out || !into) throw new Error('no transfer');
  const [newOut, newInto] = transferHalves(5000);
  const updatedAt = utcMillis(Date.now());
  return app.saveTransfer({
    kind: 'edit',
    halves: [
      { ...out, amount: newOut.amount, updatedAt },
      { ...into, amount: newInto.amount, updatedAt },
    ],
    next: [],
    fields: ['amount'],
    attachments: { add: [photo], remove: ['at-gone'] },
  });
}

/** The Entry `e1` of $45.00 with two receipts, open to be switched. */
export const openStandard = (world: World, entry: Entry) =>
  openSaves(world, {
    seed: [createEntryStatement(entry), oldReceipt('old'), oldReceipt('gone')],
  });

/** Switches `entry` to Cash to Savings; one old receipt is removed and the photo added. */
export function switchToTransfer(app: Saves, entry: Entry, photo: string) {
  const made = standardToTransfer(entry, {
    pairId: 'e2' as EntryId,
    group: 'g1',
    from: CASH,
    to: TO_SAVINGS,
    amount: { amount: entry.amount, currency: CASH.currency },
    occurredOn: entry.occurredOn,
    timeOfDay: null,
    title: entry.title,
    note: '',
    books: [],
    viewedBook: undefined,
    now: utcMillis(Date.now()),
  });
  if (!made.ok) throw new Error('fixture');
  const updated = made.value.find((half) => half.id === entry.id);
  const created = made.value.find((half) => half.id !== entry.id);
  if (!updated || !created) throw new Error('fixture');
  return app.saveTransfer({
    kind: 'convert',
    updated,
    created,
    next: [],
    fields: SWITCHED,
    attachments: { add: [photo], remove: ['at-gone'] },
  });
}

/** Both halves show these files, each file has one row, and the neighbour keeps its receipt. */
export async function expectShownByBoth(app: Saves, names: string[]) {
  expect(await shown(app.device, 'e1', 'g1')).toEqual(names);
  expect(await shown(app.device, 'e2', 'g1')).toEqual(names);
  expect(await links(app.device)).toHaveLength(names.length + 1);
  expect(await links(app.device)).toContain(NEIGHBOUR_LINK);
}
