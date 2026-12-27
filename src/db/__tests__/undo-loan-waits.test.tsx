/** An Undo of deleted Loan rows that the Save Tracker kept: it is checked again when it is written. */
import { type AccountId, buildDeleteBundle, type EntryId, utcMillis } from '@/domain';
import { expect, it } from 'vitest';

import { createEntryStatement } from '../repositories/entries-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { markerRows } from '../testing/bin-fixture';
import { testEntry, testTransfer } from '../testing/entry-fixture';
import { LOAN } from './loan-action-setup';
import { paid } from './undo-loan-setup';
import { deleted } from './undo-loan-waits-setup';

const FROM = testAccount({ id: 'from' as AccountId, name: 'From' });
const TO = testAccount({ id: 'to' as AccountId, name: 'To' });

const a = paid('a', 40000);
const b = paid('b', 40000);

it('saves one of two Undos that do not fit together when the first one waited', async () => {
  const { app, undo, keep, flush } = await deleted({ a: [a], b: [b] });
  await keep('a');
  await Promise.allSettled([undo('b')]);
  await flush();
  expect(await app.entries()).toEqual(['a', 'first', 'start']);
  expect(await app.bin()).toEqual(['b']);
});

it('saves both of two Undos that fit together when the first one waited', async () => {
  const small = paid('b', 10000);
  const { app, undo, keep, flush } = await deleted({ a: [a], b: [small] });
  await keep('a');
  await Promise.allSettled([undo('b')]);
  await flush();
  expect(await app.entries()).toEqual(['a', 'b', 'first', 'start']);
  expect(await app.bin()).toEqual([]);
});

it('never pays more than the Loan when a payment was recorded while the Undo waited', async () => {
  const { app, keep, flush, meanwhile } = await deleted({ a: [a] });
  await keep('a');
  await meanwhile(createEntryStatement(paid('new', 30000)));
  await flush();
  expect(await app.entries()).toEqual(['first', 'new', 'start']);
  expect(await app.bin()).toEqual(['a']);
});

it('still comes back when the payment recorded meanwhile leaves room for it', async () => {
  const { app, keep, flush, meanwhile } = await deleted({ a: [a] });
  await keep('a');
  await meanwhile(createEntryStatement(paid('new', 10000)));
  await flush();
  expect(await app.entries()).toEqual(['a', 'first', 'new', 'start']);
  expect(await app.bin()).toEqual([]);
});

it('brings no payment back without its Loan when that was deleted for good meanwhile', async () => {
  const { app, keep, flush, meanwhile } = await deleted({ a: [a] });
  await keep('a');
  await meanwhile(
    { sql: 'DELETE FROM entries WHERE loan_id = ?', params: [LOAN] },
    { sql: 'DELETE FROM loans WHERE id = ?', params: [LOAN] },
  );
  await flush();
  expect(await app.entries()).toEqual([]);
  expect(await app.bin()).toEqual(['a']);
});

it('comes back on a Loan that was archived meanwhile', async () => {
  const { app, keep, flush, meanwhile } = await deleted({ a: [a] });
  await keep('a');
  await meanwhile({
    sql: 'UPDATE loans SET is_archived = 1, updated_at = updated_at + 1 WHERE id = ?',
    params: [LOAN],
  });
  await flush();
  expect(await app.entries()).toEqual(['a', 'first', 'start']);
});

it('brings nothing back that was deleted forever meanwhile', async () => {
  const { app, keep, flush, meanwhile } = await deleted({ a: [a] });
  await keep('a');
  await meanwhile({ sql: "DELETE FROM recently_deleted WHERE item_id = 'a'", params: [] });
  await flush();
  expect(await app.entries()).toEqual(['first', 'start']);
});

it('brings a payment, an Entry and a Transfer back together, each with its Delete Marker', async () => {
  const { app, undo, meanwhile } = await deleted({});
  const other = testEntry({ id: 'groceries' as EntryId });
  const halves = testTransfer('move', FROM.id, TO.id);
  const bundle = buildDeleteBundle(
    [
      { type: 'entry', entry: a, categoryName: null },
      { type: 'entry', entry: other, categoryName: null },
      { type: 'transfer', halves, fromName: 'From', toName: 'To' },
    ],
    utcMillis(Date.now()),
    'g',
  );
  await meanwhile(
    ...[FROM, TO].map(accountStatement),
    ...[a, other, ...halves].map(createEntryStatement),
    ...deleteBundleStatements(bundle),
  );
  const items = await app.storage.query<{ id: string }>(
    'SELECT id FROM recently_deleted ORDER BY id',
  );
  expect(items).toHaveLength(3);
  await undo('g');
  expect(await app.entries()).toEqual(['a', 'first', 'groceries', 'move-in', 'move-out', 'start']);
  expect(await app.bin()).toEqual([]);
  const [back] = await app.storage.query<{ updated_at: number }>(
    "SELECT updated_at FROM entries WHERE id = 'a'",
  );
  expect(await markerRows({ client: app.storage }, 'recently_deleted')).toEqual(
    items.map(({ id }) => ({ row_id: id, deleted_at: back?.updated_at })),
  );
});

it('writes nothing of several items when the Loan row among them no longer fits', async () => {
  const other = testEntry({ id: 'groceries' as EntryId });
  const { app, keep, flush, meanwhile } = await deleted({ a: [other, a] });
  await keep('a');
  await meanwhile(createEntryStatement(paid('new', 30000)));
  await flush();
  expect(await app.entries()).toEqual(['first', 'new', 'start']);
  expect(await app.bin()).toEqual(['a', 'groceries']);
});
