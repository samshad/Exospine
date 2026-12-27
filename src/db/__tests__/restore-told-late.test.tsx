// "Restored" for a kept press, a Restore with its Budget and what stayed of a group (#738).
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import {
  type AccountId,
  type BudgetId,
  buildDeleteBundle,
  type DeleteTarget,
  utcMillis,
} from '@/domain';

import {
  type LateRestore,
  useRestoreGroup,
  useRestoreItem,
  useRestoreLinkChoice,
} from '../hooks/use-restore-writes';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { testAccount } from '../testing/account-fixture';
import { binEntry, writeBin } from '../testing/bin-fixture';
import { testBudget } from '../testing/budget-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { GONE, meanwhileTools } from './restore-told-setup';
import { main, waitingDatabase } from './restore-waiting-setup';

const env = waitingDatabase();
const tools = meanwhileTools(env);
const onLate = vi.fn<(late: LateRestore<unknown, unknown>) => void>();
const RESTORED = { kind: 'restored' } as const;

const useHooks = () => ({
  item: useRestoreItem(onLate),
  group: useRestoreGroup(onLate),
  with: useRestoreLinkChoice('budget', 'with', onLate),
  without: useRestoreLinkChoice('budget', 'without', onLate),
});
let hooks: { readonly current: ReturnType<typeof useHooks> };

beforeEach(() => {
  onLate.mockReset();
  hooks = renderHook(useHooks, { wrapper: wrapperFor(env.database) }).result;
});

const kinds: [string, DeleteTarget, string][] = [
  ['an Entry', { type: 'entry', entry: binEntry('x'), categoryName: null }, 'entries'],
  [
    'a Category',
    { type: 'category', category: main('x'), subcategories: [], savedTitles: [], limits: [] },
    'categories',
  ],
  [
    'an Account',
    { type: 'account', account: testAccount({ id: 'x' as AccountId, name: 'Spare' }) },
    'accounts',
  ],
];

const deletedAgain = (target: DeleteTarget) =>
  deleteBundleStatements(buildDeleteBundle([target], utcMillis(Date.now()), 'g2'));

const press = (itemId: string) => act(() => hooks.current.item.mutateAsync({ itemId }));
const toldLate = (result: object) => {
  expect(onLate).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      kind: 'settled',
      result: expect.objectContaining(result) as unknown,
    }),
  );
};

it.each(kinds)('a kept Restore of %s, then deleted for good: restored', async (_, target) => {
  const item = await env.bin(target);
  tools.onceOut(item, async (works) => {
    await works(deletedAgain(target));
    await tools.forGood(works);
  });
  await env.waits(() => press(item.id));
  await tools.flush();
  expect(await env.inBin()).toBe(0);
  toldLate(RESTORED);
});

it.each(kinds)(
  'a drop read before the Restore of %s, stored after it',
  async (_, target, table) => {
    const item = await env.bin(target);
    const drop = await tools.emptied();
    tools.onceOut(item, (works) => works(drop));
    expect(await env.restore(item)).toEqual(RESTORED);
    expect(await env.count(`${table} WHERE id = 'x'`)).toBe(1);
  },
);

it.each(kinds)(
  '%s back, its marker replaced by that drop, then deleted again',
  async (_, target) => {
    const item = await env.bin(target);
    const drop = await tools.emptied();
    tools.onceOut(item, async (works) => {
      await works(drop);
      await works(deletedAgain(target));
    });
    expect(await env.restore(item)).toEqual(RESTORED);
    expect(await env.inBin()).toBe(1);
  },
);

it('two kept presses on one item, which came back, tell nobody that it is gone', async () => {
  const item = await env.bin({ type: 'entry', entry: binEntry('x'), categoryName: null });
  await env.waits(() => press(item.id));
  await env.waits(() => press(item.id));
  await tools.flush();
  expect(await env.count("entries WHERE id = 'x'")).toBe(1);
  expect(onLate).not.toHaveBeenCalledWith(expect.objectContaining({ result: GONE }));
});

/** An Entry and its Budget, both in Recently Deleted. */
async function linkedEntry() {
  const budget = testBudget({ id: 'bud' as BudgetId, kind: 'manual' });
  const entry = binEntry('x', { manualBudgetId: budget.id });
  const target: DeleteTarget = { type: 'entry', entry, categoryName: null };
  const item = await env.bin(target);
  const second = buildDeleteBundle(
    [{ type: 'budget', budget, limits: [], manualEntryIds: [], excludedEntryIds: [] }],
    utcMillis(5000),
    'gb',
  );
  await writeBin(env.database, deleteBundleStatements(second));
  return { item, target };
}

it.each(['with', 'without'] as const)('Restore %s its Budget, after Empty now', async (mode) => {
  const { item } = await linkedEntry();
  await env.waits(() => env.hooks.current.empty.mutateAsync());
  expect(await act(() => hooks.current[mode].mutateAsync(item.id))).toEqual(GONE);
});

it.each(['with', 'without'] as const)('Restore %s its Budget, which landed', async (mode) => {
  const { item, target } = await linkedEntry();
  tools.onceOut(item, async (works) => {
    await works(deletedAgain(target));
    await tools.forGood(works);
  });
  expect(await act(() => hooks.current[mode].mutateAsync(item.id))).toEqual(RESTORED);
  expect(await env.count("entries WHERE id = 'x'")).toBe(0);
});

/** One Entry that can come back and one whose Account is not there. */
async function oneStays() {
  const entries = [binEntry('x'), binEntry('y', { accountId: 'none' as AccountId })];
  const targets = entries.map((entry) => ({ type: 'entry', entry, categoryName: null }) as const);
  const bundle = buildDeleteBundle(targets, utcMillis(5000), 'g');
  await writeBin(env.database, deleteBundleStatements(bundle));
}

it('Restore all does not say that an item stayed when Empty now took that one too', async () => {
  await oneStays();
  await env.waits(() => env.hooks.current.empty.mutateAsync());
  expect(await act(() => hooks.current.group.mutateAsync('g'))).toEqual({ restored: 0, kept: 0 });
});

it('Restore all still says that an item stayed', async () => {
  await oneStays();
  expect(await act(() => hooks.current.group.mutateAsync('g'))).toEqual({ restored: 1, kept: 1 });
});
