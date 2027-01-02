/** The monthly bill of the Mark paid and Skip tests, what its presses store, and one old receipt. */
import { type Entry, type EntryId, planResolution, RESOLUTION_FIELDS, utcMillis } from '@/domain';

import type { ResolveResult } from '../../hooks/resolve-input';
import { createEntryStatement } from '../../repositories/entries-repository';
import { bill, day, eid } from '../schedule-fixtures';
import type { Saves } from './attachment-saves';
import { NEIGHBOUR, NEIGHBOUR_LINK } from './attachment-saves-rows';
import { storedAttachment } from './attachments';
import type { Device } from './sync-devices';

/** 12.00 out of Cash every month, due 5 Dec 2026. */
export const BILL = bill('e1', '2026-12-05');

export const WAITING = 'e1 scheduled 1200 outflow default 2026-12-05 -';
export const PAID = 'e1 posted 1200 outflow default 2026-12-10 -';
export const SKIPPED = 'e1 skipped 1200 outflow default 2026-12-05 -';
export const NEXT = 'e1_n1 scheduled 1200 outflow default 2027-01-05 -';

/** The two presses: what `money` then says, without the neighbour. */
export const PRESSES = [
  ['Mark paid', 'pay', [PAID, NEXT]],
  ['Skip', 'skip', [SKIPPED, NEXT]],
] as const;

export const stored = (lines: readonly string[]) => [...lines, NEIGHBOUR];
/** What `links` says: the given ones and the neighbour's own receipt. */
export const linked = (...own: string[]) => [...own, NEIGHBOUR_LINK];

export const planOf = (
  rows: readonly Entry[],
  action: 'pay' | 'skip' = 'pay',
  amount: Entry['amount'] | null = null,
) =>
  planResolution(rows, {
    action,
    paidOn: day('2026-12-10'),
    amount,
    fromNowOn: false,
    fallbackId: () => 'fb',
    stamp: 'now',
    now: utcMillis(50_000),
  });

export const seedBill = createEntryStatement(BILL);

/** A receipt the bill already has. */
export const OLD_RECEIPT = storedAttachment({
  id: 'at-old',
  entryId: eid('e1'),
  driveFileId: 'drive-file-old',
  fileName: 'old.pdf',
});

/** The press of `app.resolve`, keeping its answer for Undo. */
export async function resolveKept(
  app: Saves,
  action: 'pay' | 'skip',
  add: readonly string[],
): Promise<ResolveResult> {
  let result: ResolveResult | undefined;
  const error = await app.press(async ({ resolve }) => {
    result = await resolve.mutateAsync({
      plans: [planOf([BILL], action)],
      fields: RESOLUTION_FIELDS,
      attachments: { add, remove: [], entryId: 'e1' as EntryId },
    });
  });
  if (!result) throw new Error(`the press failed: ${String(error)}`);
  return result;
}

/** "id due-date" of every stored Entry that has one. */
export const dues = async (device: Device) =>
  (
    await device.database.client.query<{ id: string; due_on: string }>(
      'SELECT id, due_on FROM entries WHERE due_on IS NOT NULL ORDER BY id',
    )
  ).map(({ id, due_on }) => `${id} ${due_on}`);
