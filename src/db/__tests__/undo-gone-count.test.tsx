// How many items of a delete action are gone for good, told by their Delete Markers (#738).
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import {
  type AccountId,
  buildDeleteBundle,
  DEFAULT_ACCOUNT_ID,
  type DeleteTarget,
  type RecentlyDeletedItem,
  utcMillis,
} from '@/domain';

import { type LateUndoGroup, useUndoGroup } from '../hooks/use-undo-group';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import {
  deleteForeverStatements,
  restoreStatements,
} from '../repositories/recently-deleted-restore';
import { countGoneForGood } from '../repositories/recently-deleted-undo-gone';
import { binEntry, writeBin } from '../testing/bin-fixture';
import { categorySeed } from '../testing/catalog-fixtures';
import { testTransfer } from '../testing/entry-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { meanwhileTools } from './restore-told-setup';
import { main, sub, waitingDatabase } from './restore-waiting-setup';

const env = waitingDatabase();
const tools = meanwhileTools(env);

const entry = (id: string): DeleteTarget => ({
  type: 'entry',
  entry: binEntry(id),
  categoryName: null,
});

const transfer: DeleteTarget = {
  type: 'transfer',
  halves: testTransfer('t1', DEFAULT_ACCOUNT_ID, 'sav' as AccountId),
  fromName: 'Cash',
  toName: 'Savings',
};

const category: DeleteTarget = {
  type: 'category',
  category: sub,
  subcategories: [],
  savedTitles: [],
  limits: [],
};

async function binned(group: string, ...targets: readonly DeleteTarget[]) {
  const bundle = buildDeleteBundle(targets, utcMillis(5000), group);
  await writeBin(env.database, deleteBundleStatements(bundle));
  return bundle.items;
}

const now = () => utcMillis(Date.now());
const emptied = async () => tools.write(await tools.emptied());
const count = (group: string) => countGoneForGood(env.database.client, group);
const comesBack = (item: RecentlyDeletedItem | undefined) =>
  tools.write(item === undefined ? [] : restoreStatements(item, now()));

it('counts only the markers of its own group, whatever its id looks like', async () => {
  await binned('g', entry('e1'));
  await binned('g2', entry('e2'), entry('e3'));
  await binned('G', entry('e4'));
  await binned('_', entry('e5'));
  await emptied();
  const groups = ['g', 'g2', 'G', '_', '%', 'e'];
  expect(await Promise.all(groups.map(count))).toEqual([1, 2, 1, 1, 0, 0]);
});

it.each([
  ['an Entry', entry('e1')],
  ['a Transfer', transfer],
  ['a Category', category],
])('is 0 while %s of the group came back, though the rest is gone', async (_, target) => {
  await writeBin(env.database, categorySeed([main('a')]));
  const [first] = await binned('g', target, entry('rest'));
  await comesBack(first);
  await emptied();
  expect(await count('g')).toBe(0);
});

it('is 0 while a part is in the bin, also when it came back and was deleted again', async () => {
  const [first, second] = await binned('g', entry('e1'), entry('e2'));
  if (first === undefined || second === undefined) throw new Error('no items');
  await tools.write(deleteForeverStatements(second, now()));
  expect(await count('g')).toBe(0);
  await comesBack(first);
  await tools.write([{ sql: "DELETE FROM entries WHERE id = 'e1'", params: [] }]);
  await binned('later', entry('e1'));
  expect(await count('g')).toBe(0);
  await emptied();
  expect(await count('g')).toBe(2);
});

it('tells a waiting Undo of two that both are gone, also when one was gone at the press', async () => {
  const onLate = vi.fn<(late: LateUndoGroup) => void>();
  const wrapper = wrapperFor(env.database);
  const { result } = renderHook(() => useUndoGroup(onLate), { wrapper });
  const [first] = await binned('g', entry('e1'), entry('e2'));
  if (first === undefined) throw new Error('no item');
  await tools.write(deleteForeverStatements(first, now()));
  await env.waits(() => act(() => result.current.mutateAsync('g')));
  await emptied();
  await tools.flush();
  const error: unknown = expect.objectContaining({ items: 2 });
  expect(onLate.mock.calls).toEqual([[{ kind: 'failed', groupId: 'g', error }]]);
});
