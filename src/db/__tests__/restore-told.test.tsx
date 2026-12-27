// "Restored" is told only when something came back (#738).
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import {
  buildDeleteBundle,
  type BookId,
  type AccountId,
  type DeleteTarget,
  utcMillis,
} from '@/domain';

import { type LateRestore, useRestoreItem } from '../hooks/use-restore-writes';
import type { RestoreItemInput } from '../hooks/use-restore-writes';
import type { RestoreOutcome } from '../repositories/recently-deleted-restore';
import { listAccounts } from '../repositories/accounts-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { restoreStatements } from '../repositories/recently-deleted-restore';
import { binEntry, DAY, writeBin } from '../testing/bin-fixture';
import { bookSeed, testBook } from '../testing/catalog-fixtures';
import { wrapperFor } from '../testing/query-wrapper';
import { GONE, meanwhileTools } from './restore-told-setup';
import { waitingDatabase } from './restore-waiting-setup';

const env = waitingDatabase();
const tools = meanwhileTools(env);
const onLate = vi.fn<(late: LateRestore<RestoreItemInput, RestoreOutcome>) => void>();
let late: { readonly current: ReturnType<typeof useRestoreItem> };

beforeEach(() => {
  onLate.mockReset();
  late = renderHook(() => useRestoreItem(onLate), { wrapper: wrapperFor(env.database) }).result;
});

const book: DeleteTarget = { type: 'book', book: testBook({ id: 'old' as BookId, name: 'Old' }) };
const entry: DeleteTarget = { type: 'entry', entry: binEntry('e1'), categoryName: null };
const account = async (): Promise<DeleteTarget> => {
  const [cash] = await listAccounts(env.database.client);
  if (cash === undefined) throw new Error('no account');
  return {
    type: 'account',
    account: { ...cash, id: 'a1' as AccountId, name: 'Spare', isDefault: false },
  };
};

const press = (itemId: string) => act(() => late.current.mutateAsync({ itemId }));
const settledWith = (result: RestoreOutcome): unknown =>
  expect.objectContaining({ kind: 'settled', result: expect.objectContaining(result) as unknown });

it.each<[string, () => DeleteTarget | Promise<DeleteTarget>]>([
  ['a Book', () => book],
  ['an Entry', () => entry],
  ['an Account', account],
])('a Restore of %s is not told as done when Empty now took it first', async (_, target) => {
  const item = await env.bin(await target());
  await env.waits(() => env.hooks.current.empty.mutateAsync());
  expect(await env.restore(item)).toEqual(GONE);
  expect(await env.count("books WHERE id = 'old'")).toBe(0);
});

it('a kept Restore is told late that the item had gone', async () => {
  const item = await env.bin(book);
  await env.waits(() => env.hooks.current.empty.mutateAsync());
  await env.waits(() => press(item.id));
  await tools.flush();
  expect(onLate).toHaveBeenCalledExactlyOnceWith(settledWith(GONE));
});

it('gone is told although the device clock was put back since the delete', async () => {
  const bundle = buildDeleteBundle([book], utcMillis(Date.now() + 30 * DAY), 'g');
  await writeBin(env.database, deleteBundleStatements(bundle));
  const [item] = bundle.items;
  if (item === undefined) throw new Error('no item');
  await env.waits(() => env.hooks.current.empty.mutateAsync());
  expect(await env.restore(item)).toEqual(GONE);
});

it('a drop read before the Restore and stored after it leaves it told as restored', async () => {
  const item = await env.bin(book);
  const drop = await tools.emptied();
  tools.onceOut(item, (works) => works(drop));
  expect(await env.restore(item)).toEqual({ kind: 'restored' });
  expect(await env.count("books WHERE id = 'old'")).toBe(1);
});

it('an item that another tab restored is told as restored', async () => {
  const item = await env.bin(book);
  await env.waits(() => press(item.id));
  await tools.write(restoreStatements(item, utcMillis(Date.now() + 1000)));
  await tools.flush();
  expect(onLate).toHaveBeenCalledExactlyOnceWith(settledWith({ kind: 'restored' }));
});

it('held back once and landed by the second plan, then deleted for good: restored', async () => {
  const item = await env.bin(book);
  await env.waits(() => press(item.id));
  await tools.write(bookSeed([testBook({ id: 'other' as BookId, name: 'Other' })]));
  tools.onceOut(item, async (works) => {
    const again = buildDeleteBundle([book], utcMillis(Date.now()), 'g2');
    await works(deleteBundleStatements(again));
    await tools.forGood(works);
  });
  await tools.flush();
  expect(await env.count("books WHERE id = 'old'")).toBe(0);
  expect(await env.inBin()).toBe(0);
  expect(onLate).toHaveBeenCalledExactlyOnceWith(settledWith({ kind: 'restored' }));
});
