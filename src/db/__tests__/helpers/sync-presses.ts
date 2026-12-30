/** What a person presses on a Device: Pay, delete of a Transfer, and the switch to a Transfer. */
import {
  type CivilDate,
  type CurrencyCode,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  type MinorUnits,
  planResolution,
  RESOLUTION_FIELDS,
  standardToTransfer,
  utcMillis,
} from '@/domain';

import { useDeleteTransfer } from '../../hooks/use-delete-writes';
import { useResolve } from '../../hooks/use-resolution-writes';
import { useSaveTransfer } from '../../hooks/use-transfer-writes';
import { getEntry, getTransferHalves } from '../../repositories/entries-repository';
import type { EntryEditFields } from '../../repositories/entry-columns';
import { testAccount } from '../../testing/account-fixture';
import { withHook } from './sync-bills';
import type { Device } from './sync-devices';

async function stored(device: Device, id: string) {
  const entry = await getEntry(device.database.client, id as EntryId);
  if (!entry) throw new Error(`no entry ${id}`);
  return entry;
}

/** Mark paid on a waiting row, for `cents`, dated `paidOn`; the next one keeps the planned amount. */
export async function pressPay(device: Device, id: string, paidOn: string, cents: number) {
  const plan = planResolution([await stored(device, id)], {
    action: 'pay',
    paidOn: paidOn as CivilDate,
    amount: cents as MinorUnits,
    fromNowOn: false,
    fallbackId: () => 'unused',
    stamp: 'now',
    now: utcMillis(Date.now()),
  });
  await withHook(device, useResolve, (resolve) =>
    resolve.mutateAsync({ plans: [plan], fields: [...RESOLUTION_FIELDS, 'amount'] }),
  );
}

/** A person deletes a Transfer: both halves, as one item, into Recently Deleted. */
export async function deleteTransfer(device: Device, group: string) {
  const [out, into] = await getTransferHalves(device.database.client, group);
  if (!out || !into) throw new Error(`no transfer ${group}`);
  await withHook(device, useDeleteTransfer, (remove) =>
    remove.mutateAsync({ halves: [out, into], fromName: 'Cash', toName: 'Savings' }),
  );
}

const SWITCHED: EntryEditFields = [
  'accountId',
  'categoryId',
  'subcategoryId',
  'kind',
  'direction',
  'amount',
  'currency',
  'occurredOn',
  'timeOfDay',
  'title',
  'bookId',
  'transferGroup',
  'note',
  'equivalentAmount',
  'equivalentCurrency',
];

/** Turns the Standard Entry `id` into a Transfer to `acc-1`, with the new half `pairId`. */
export async function switchToTransfer(device: Device, id: string, pairId: string, group: string) {
  const entry = await stored(device, id);
  const halves = standardToTransfer(entry, {
    pairId: pairId as EntryId,
    group,
    from: testAccount({ id: DEFAULT_ACCOUNT_ID }),
    to: testAccount({ name: 'Savings' }),
    amount: { amount: entry.amount, currency: 'CAD' as CurrencyCode },
    occurredOn: entry.occurredOn,
    timeOfDay: null,
    title: entry.title,
    note: '',
    books: [],
    viewedBook: undefined,
    now: utcMillis(Date.now()),
  });
  if (!halves.ok) throw new Error(`no transfer: ${JSON.stringify(halves.error)}`);
  const [updated, created] = halves.value;
  await withHook(device, useSaveTransfer, (save) =>
    save.mutateAsync({ kind: 'convert', updated, created, next: [], fields: SWITCHED }),
  );
}
