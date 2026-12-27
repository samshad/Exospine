/** What is stored when a Budget is saved after a merge or a delete that it did not know of (#738). */
import type { Budget, CurrencyCode } from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { updateBudgetStatement } from '../repositories/budgets-repository';
import { from, into, third } from './account-merge-guard-setup';
import {
  cats,
  listsOf,
  merges,
  mergeThenSave,
  openSave,
  other,
  saveBehindMerge,
  source,
  target,
} from './budget-save-setup';
import { budget, edited, sub } from './category-merge-guard-setup';

const [[, mergeCategory], [, mergeAccounts]] = merges;
const lists = (accounts: unknown[], included: unknown[], excluded: unknown[] = []) => ({
  accountIds: accounts,
  includedCategoryIds: included,
  excludedCategoryIds: excluded,
});

describe.each([
  ['waited for', saveBehindMerge],
  ['kept', mergeThenSave],
])('a Budget save after a merge, %s', (_name, run) => {
  it.each(merges)('does not name the %s that is gone', async (kind, merge) => {
    const app = await openSave();
    await run(app, merge);
    const after = await app.now();
    expect([after.name, after.amount]).toEqual(['Food', 75000]);
    expect(listsOf(after)).toEqual(
      kind === 'Category' ? lists([from.id], [target.id]) : lists([into.id], [source.id]),
    );
  });

  it.each(merges)('keeps what was added too, %s', async (kind, merge) => {
    const app = await openSave();
    await run(app, merge, {
      accountIds: [from.id, third.id],
      includedCategoryIds: cats(source, other),
    });
    expect(listsOf(await app.now())).toEqual(
      kind === 'Category'
        ? lists([from.id, third.id], cats(target, other))
        : lists([into.id, third.id], cats(source, other)),
    );
  });
});

describe('the lists of a Budget saved after a merge', () => {
  it('drop what was taken out, also the target: the first example of the answer', async () => {
    const app = await openSave({ includedCategoryIds: cats(source, target, other) });
    await mergeThenSave(app, mergeCategory, { includedCategoryIds: cats(source, other) });
    expect((await app.now()).includedCategoryIds).toEqual([other.id]);
  });

  it('keep the target when the source was taken out and another is gone: the second', async () => {
    const app = await openSave({ includedCategoryIds: cats(source, other, target) });
    await app.keep(app.mergeCategory);
    await app.keep(app.mergeOther);
    await app.keep(() => app.save({ includedCategoryIds: cats(other, target) }));
    await app.storageBack();
    expect((await app.now()).includedCategoryIds).toEqual([target.id]);
  });

  it('never become empty, which would mean "all"', async () => {
    const app = await openSave({ includedCategoryIds: cats(target, other) });
    await app.keep(app.mergeCategory);
    await app.keep(() => app.save({ includedCategoryIds: cats(source) }));
    await app.storageBack();
    expect((await app.now()).includedCategoryIds).toEqual(cats(target, other));
  });

  it('never become empty for the Accounts either, and the person is told', async () => {
    const app = await openSave({ accountIds: [into.id, third.id] });
    const result = await saveBehindMerge(app, mergeAccounts, { accountIds: [from.id] });
    expect(result).toMatchObject({ kind: 'saved', gone: ['account'] });
    expect((await app.now()).accountIds).toEqual([into.id, third.id]);
  });

  it('stay "All except"', async () => {
    const app = await openSave({
      includedCategoryIds: [],
      excludedCategoryIds: cats(source),
    });
    await mergeThenSave(app, mergeCategory, { excludedCategoryIds: cats(source, other) });
    expect(listsOf(await app.now())).toEqual(lists([from.id], [], cats(target, other)));
  });

  it('follow two merges in a row', async () => {
    const app = await openSave();
    await app.keep(app.mergeCategory);
    await app.keep(() => app.save());
    await act(app.mergeOn);
    await app.storageBack();
    expect(await app.ids()).not.toContain(source.id);
    const { includedCategoryIds } = await app.now();
    const live = await app.ids();
    expect(includedCategoryIds).toHaveLength(1);
    expect(live).toEqual(expect.arrayContaining([...includedCategoryIds]));
  });

  it('keep a Subcategory beside its merged main Category', async () => {
    const app = await openSave({ includedCategoryIds: cats(source, sub) });
    await mergeThenSave(app, mergeCategory);
    expect((await app.now()).includedCategoryIds).toEqual(cats(target, sub));
  });

  it('are both mended when both merges waited', async () => {
    const app = await openSave();
    await app.keep(app.mergeCategory);
    await app.keep(app.mergeAccounts);
    await app.keep(() => app.save());
    await app.storageBack();
    expect(listsOf(await app.now())).toEqual(lists([into.id], [target.id]));
  });

  it('leave out an added Category that was deleted, not merged', async () => {
    const app = await openSave();
    await app.db.transaction([{ sql: 'DELETE FROM categories WHERE id = ?', params: [other.id] }]);
    await act(() => app.save({ includedCategoryIds: cats(source, other) }));
    expect((await app.now()).includedCategoryIds).toEqual([source.id]);
  });

  it('are written as sent when the stored Budget named the gone id before', async () => {
    const gone = ['gone'] as unknown as Budget['accountIds'];
    const app = await openSave({ accountIds: gone });
    await act(() => app.save({ accountIds: [...gone, third.id] }));
    expect((await app.now()).accountIds).toEqual(['gone', third.id]);
  });
});

describe('nothing of a Budget is saved', () => {
  it.each([
    ['the currency', {}, { currency: 'EUR' as CurrencyCode }],
    ['the Side', {}, { side: 'income' as const }],
    [
      '"Only selected" to "All except"',
      {},
      { includedCategoryIds: [], excludedCategoryIds: cats(source) },
    ],
    [
      '"All except" to "Only selected"',
      { includedCategoryIds: [], excludedCategoryIds: cats(source) },
      { includedCategoryIds: cats(source), excludedCategoryIds: [] },
    ],
  ])('when %s changed and a list brings in a gone id', async (_name, stored, change) => {
    const app = await openSave(stored);
    await act(app.mergeCategory);
    const before = await app.row();
    await act(async () => {
      await expect(app.save(change)).rejects.toThrow('Not saved.');
    });
    expect(await app.row()).toEqual(before);
    expect(app.unsaved()).toBe(0);
  });

  it.each(merges)('when it is new and names a gone %s', async (_kind, merge) => {
    const app = await openSave();
    await act(() => merge(app));
    await act(async () => {
      await expect(app.create()).rejects.toThrow('Not saved.');
    });
    expect(await app.fresh()).toBeNull();
  });

  it('but a change to "All except" is saved when only an Account is gone', async () => {
    const app = await openSave();
    await mergeThenSave(app, mergeAccounts, {
      includedCategoryIds: [],
      excludedCategoryIds: cats(other),
    });
    expect(listsOf(await app.now())).toEqual(lists([into.id], [], [other.id]));
  });
});

it('a save that brings in no gone id writes the same row as before', async () => {
  const change = {
    currency: 'EUR' as CurrencyCode,
    accountIds: [third.id, from.id],
    includedCategoryIds: [],
    excludedCategoryIds: cats(other, source),
  };
  const [old, app] = [await openSave(), await openSave()];
  await old.db.transaction([
    updateBudgetStatement({ ...budget, ...edited, ...change }, 1 as never),
  ]);
  await act(() => app.save(change));
  const [[a], [b]] = [await old.row(), await app.row()];
  expect({ ...b, updated_at: 0 }).toEqual({ ...a, updated_at: 0 });
});

it('the same save sent again gives the same row, stamped once more', async () => {
  const app = await openSave();
  await act(app.mergeCategory);
  const send = { includedCategoryIds: cats(source, other) };
  await act(() => app.save(send));
  const [first] = await app.row();
  await act(() => app.save(send));
  const [second] = await app.row();
  expect({ ...second, updated_at: 0 }).toEqual({ ...first, updated_at: 0 });
  expect(second?.updated_at).toBeGreaterThan(Number(first?.updated_at));
});
