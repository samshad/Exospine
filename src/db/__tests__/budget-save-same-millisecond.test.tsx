/** What a Budget save tells when a merge lands beside it, also in the same millisecond (#738). */
import type { Budget } from '@/domain';
import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { from, into, third } from './account-merge-guard-setup';
import {
  afterTheSave,
  cats,
  listsOf,
  merges,
  mergeThenSave,
  openSave,
  other,
  type SaveApp,
  saveBehindMerge,
  source,
  target,
  told,
} from './budget-save-setup';
import { budget } from './category-merge-guard-setup';

const [[, mergeCategory], [, mergeAccounts]] = merges;
const saved = (...gone: string[]) => ({ kind: 'saved', gone });

/** The device clock stands still at `at.now` until the test moves it. */
function holdClock(at = { now: Date.now() }) {
  vi.spyOn(Date, 'now').mockImplementation(() => at.now);
  return at;
}
afterEach(() => {
  vi.restoreAllMocks();
});

const stamp = (
  app: SaveApp,
  table: 'accounts' | 'budgets' | 'categories',
  id: string,
  at: number,
) =>
  app.db.transaction([
    { sql: `UPDATE ${table} SET updated_at = ? WHERE id = ?`, params: [at, id] },
  ]);

interface Case {
  readonly list: string;
  readonly table: 'accounts' | 'categories';
  readonly sourceId: string;
  readonly merge: (typeof merges)[number][1];
  readonly gone: 'account' | 'category';
  readonly stored: Partial<Budget>;
  /** Adds the source of the merge to the stored list. */
  readonly change: Partial<Budget>;
  /** The list once a merge after the save has put its target in the place of the source. */
  readonly merged: Partial<Budget>;
}
const category = {
  table: 'categories',
  sourceId: source.id,
  merge: mergeCategory,
  gone: 'category',
} as const;
const cases: readonly Case[] = [
  {
    list: 'Account',
    table: 'accounts',
    sourceId: from.id,
    merge: mergeAccounts,
    gone: 'account',
    stored: { accountIds: [third.id] },
    change: { accountIds: [third.id, from.id] },
    merged: { accountIds: [third.id, into.id] },
  },
  {
    ...category,
    list: 'included Category',
    stored: { includedCategoryIds: cats(other) },
    change: { includedCategoryIds: cats(other, source) },
    merged: { includedCategoryIds: cats(other, target) },
  },
  {
    ...category,
    list: 'excluded Category',
    stored: { includedCategoryIds: [], excludedCategoryIds: cats(other) },
    change: { excludedCategoryIds: cats(other, source) },
    merged: { excludedCategoryIds: cats(other, target) },
  },
];

describe.each(cases)('a picked $list, all in one millisecond', (one) => {
  const { table, sourceId, merge, gone, stored, change, merged } = one;

  it('is told when the merge lands first, then the save', async () => {
    const app = await openSave(stored);
    holdClock();
    expect(await saveBehindMerge(app, merge, change)).toMatchObject(saved(gone));
    expect(listsOf(await app.now())).toMatchObject(stored);
  });

  it('is not told when the save lands first, then the merge', async () => {
    const app = await openSave(stored);
    holdClock();
    afterTheSave(app, () => merge(app));
    expect(await act(() => app.save(change))).toMatchObject(saved());
    expect(listsOf(await app.now())).toMatchObject(merged);
  });

  it('is not told either when the row of the source is ahead of this clock', async () => {
    const app = await openSave(stored);
    const { now } = holdClock();
    await stamp(app, table, sourceId, now + 1e7);
    afterTheSave(app, () => merge(app));
    expect(await act(() => app.save(change))).toMatchObject(saved());
    expect(listsOf(await app.now())).toMatchObject(merged);
  });
});

const stored: Partial<Budget> = { accountIds: [into.id, third.id] };
const change: Partial<Budget> = { accountIds: [from.id] };

describe('the merge lands first, then the save', () => {
  it.each([1, -1])('and the save %i ms from the merge is told', async (step) => {
    const app = await openSave(stored);
    const at = holdClock();
    await app.keep(() => mergeAccounts(app));
    at.now += step;
    expect(await act(() => app.save(change))).toMatchObject(saved('account'));
  });

  it('and a kept save of the same millisecond is told once', async () => {
    const app = await openSave(stored);
    holdClock();
    await mergeThenSave(app, mergeAccounts, change);
    expect((await app.now()).accountIds).toEqual([into.id, third.id]);
    expect(told(app)).toMatchObject([saved('account')]);
  });

  it('and is told when Account and Budget had one stamp ahead of this clock', async () => {
    const app = await openSave(stored);
    const at = holdClock();
    const ahead = at.now + 1e7;
    await stamp(app, 'budgets', budget.id, ahead);
    await stamp(app, 'accounts', from.id, ahead);
    await app.keep(() => mergeAccounts(app));
    at.now += 60_000;
    expect(await act(() => app.save(change))).toMatchObject(saved('account'));
    expect((await app.now()).accountIds).toEqual([into.id, third.id]);
    // The Delete Marker is 1 above the Account, the save exactly 2 above the marker.
    expect(await app.row()).toMatchObject([{ updated_at: ahead + 1 + 2 }]);
  });

  it('and is told when the stored Budget named the Account, so the merge stamped it', async () => {
    const app = await openSave({ accountIds: [from.id, third.id] });
    holdClock();
    // Taking `third` out is a change on a list that names a gone id.
    expect(await saveBehindMerge(app, mergeAccounts, change)).toMatchObject(saved('account'));
  });
});

describe('the save lands first, then a merge that was pressed before it', () => {
  it('and nothing is told when the kept merge fails once more', async () => {
    const app = await openSave(stored);
    await app.keep(() => mergeAccounts(app));
    // In the same pass that writes the save.
    const fails = [true];
    Object.defineProperty(app.disk, 'failing', { get: () => fails.pop() ?? false });
    expect(await act(() => app.save(change))).toMatchObject(saved());
    expect((await app.now()).accountIds).toEqual([from.id]);
    await app.storageBack();
    expect(await app.accountIds()).not.toContain(from.id);
    expect((await app.now()).accountIds).toEqual([into.id]);
  });

  it('and nothing is told when the merge is planned again after a change of its tables', async () => {
    const app = await openSave(stored);
    await app.keep(() => mergeAccounts(app));
    await stamp(app, 'accounts', into.id, Date.now());
    const held: (() => void)[] = [];
    const isHeld = (count: number) =>
      vi.waitFor(() => {
        expect(held).toHaveLength(count);
      });
    app.disk.held = held;
    // Held writes: the old merge, the save, and the merge that is planned again.
    const result = await act(async () => {
      const saving = app.save(change);
      await isHeld(1);
      held[0]?.();
      await isHeld(2);
      held[1]?.();
      await isHeld(3);
      expect((await app.now()).accountIds).toEqual([from.id]);
      app.disk.held = null;
      held[2]?.();
      return saving;
    });
    expect(result).toMatchObject(saved());
    await app.storageBack();
    expect((await app.now()).accountIds).toEqual([into.id]);
  });
});

describe('an ordinary save, with nothing gone', () => {
  it.each([
    ['is stamped with the time of the press', -1000, 0],
    ['is stamped 1 above a Budget that is ahead of this clock', 1000, 1001],
  ])('%s', async (_name, budgetAt, expected) => {
    const app = await openSave(stored);
    const { now } = holdClock();
    await stamp(app, 'budgets', budget.id, now + budgetAt);
    // The Delete Marker of a row that the save does not send is far ahead and does not count.
    await stamp(app, 'categories', source.id, now + 1e7);
    await act(app.mergeCategory);
    await stamp(app, 'budgets', budget.id, now + budgetAt);
    await act(() => app.save({ ...change, includedCategoryIds: cats(other) }));
    expect(await app.row()).toMatchObject([{ updated_at: now + expected }]);
  });
});
