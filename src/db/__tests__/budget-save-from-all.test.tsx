/** A Budget that counts all, saved with picks of which some or all were merged or deleted meanwhile (#738). */
import type { Budget } from '@/domain';
import { utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useDeleteAccount } from '../hooks/use-account-writes';
import { saveBudgetStatement } from '../repositories/budgets-repository';
import { wrapperFor } from '../testing/query-wrapper';
import { from, into, third } from './account-merge-guard-setup';
import {
  afterTheSave,
  ALL,
  cats,
  drop,
  listsOf,
  openSave,
  other,
  type SaveApp,
  source,
  target,
  told,
} from './budget-save-setup';
import { budget, edited } from './category-merge-guard-setup';

const saved = (...gone: string[]) => ({ kind: 'saved', gone });

type Gone = (app: SaveApp) => Promise<unknown>;
const merged: Gone = (app) => app.mergeCategory();
const mergedAccount: Gone = (app) => app.mergeAccounts();

/** The stored Budget counts all; what is picked is gone before the save is written. */
const openAll = async (kind: Budget['kind'] = 'automatic') => {
  const app = await openSave({ ...ALL, kind });
  await app.db.transaction([{ sql: 'UPDATE budgets SET kind = ?', params: [kind] }]);
  return app;
};

const onlyGone: [string, Budget['kind'], Partial<Budget>, Gone][] = [
  ['"All" to "Only selected", merged', 'automatic', { includedCategoryIds: cats(source) }, merged],
  [
    '"All" to "Only selected", deleted',
    'automatic',
    { includedCategoryIds: cats(other) },
    drop('categories', other.id),
  ],
  ['"All" to "All except", merged', 'automatic', { excludedCategoryIds: cats(source) }, merged],
  [
    '"All" to "All except", deleted',
    'automatic',
    { excludedCategoryIds: cats(other) },
    drop('categories', other.id),
  ],
  ['all Accounts to one, merged', 'automatic', { accountIds: [from.id] }, mergedAccount],
  [
    'all Accounts to one, deleted',
    'automatic',
    { accountIds: [third.id] },
    drop('accounts', third.id),
  ],
  [
    'Manual to Automatic',
    'manual',
    { kind: 'automatic', includedCategoryIds: cats(source) },
    merged,
  ],
  [
    'an Account that is gone beside a Category that is there',
    'automatic',
    { accountIds: [from.id], includedCategoryIds: cats(other) },
    mergedAccount,
  ],
];

describe('nothing is saved of a Budget that counts all when every pick is gone', () => {
  it.each(onlyGone)('by the statement: %s', async (_name, kind, change, gone) => {
    const app = await openAll(kind);
    await act(() => gone(app));
    const before = await app.row();
    const opened = { ...budget, ...ALL, kind };
    const next = { ...edited, ...ALL, kind, ...change };
    await app.db.transaction([saveBudgetStatement(next, opened, utcMillis(Date.now()))]);
    expect(await app.row()).toEqual(before);
  });

  it.each(onlyGone)('waited for: %s', async (_name, kind, change, gone) => {
    const app = await openAll(kind);
    await act(() => gone(app));
    const before = await app.row();
    await act(async () => {
      await expect(app.save(change)).rejects.toThrow('Not saved.');
    });
    expect(await app.row()).toEqual(before);
    expect(app.unsaved()).toBe(0);
  });

  it.each(onlyGone)('kept: %s', async (_name, kind, change, gone) => {
    const app = await openAll(kind);
    await act(() => gone(app));
    const before = await app.row();
    await app.keep(() => app.save(change));
    await app.storageBack();
    expect(told(app)).toEqual([expect.objectContaining({ kind: 'not-saved' })]);
    expect(await app.row()).toEqual(before);
  });
});

it.each<[string, Partial<Budget>, Partial<Budget>, Gone, string]>([
  [
    '"Only selected"',
    { includedCategoryIds: cats(source, other) },
    { includedCategoryIds: cats(other) },
    merged,
    'category',
  ],
  [
    '"All except"',
    { excludedCategoryIds: cats(source, other) },
    { excludedCategoryIds: cats(other) },
    merged,
    'category',
  ],
  [
    'the Accounts',
    { accountIds: [from.id, third.id] },
    { accountIds: [third.id] },
    mergedAccount,
    'account',
  ],
])('a pick that is there is saved beside a gone one: %s', async (_n, sent, left, gone, name) => {
  const app = await openAll();
  await act(() => gone(app));
  expect(await act(() => app.save(sent))).toMatchObject(saved(name));
  const after = await app.now();
  expect(after.name).toBe('Food');
  expect(listsOf(after)).toEqual({ ...ALL, ...left });
});

it('a Budget that counts all is saved as before when nothing is picked', async () => {
  const app = await openAll();
  await act(app.mergeCategory);
  await act(app.mergeAccounts);
  expect(await act(() => app.save())).toMatchObject(saved());
  expect(await app.now()).toMatchObject({ name: 'Food', ...ALL });
});

describe('a save that landed is "Saved." though its only pick goes before the check', () => {
  const later: [string, Partial<Budget>, Gone, Partial<Budget>][] = [
    [
      'Category merged',
      { includedCategoryIds: cats(source) },
      merged,
      { includedCategoryIds: cats(target) },
    ],
    [
      'Category deleted',
      { includedCategoryIds: cats(other) },
      drop('categories', other.id),
      { includedCategoryIds: cats(other) },
    ],
    ['Account merged', { accountIds: [from.id] }, mergedAccount, { accountIds: [into.id] }],
    [
      'Account deleted',
      { accountIds: [third.id] },
      drop('accounts', third.id),
      { accountIds: [third.id] },
    ],
  ];
  it.each(later)('%s, waited for', async (_name, change, gone, left) => {
    const app = await openAll();
    afterTheSave(app, () => gone(app));
    expect(await act(() => app.save(change))).toMatchObject(saved());
    expect(await app.now()).toMatchObject({ name: 'Food', ...ALL, ...left });
  });

  it.each(later)('%s, kept', async (_name, change, gone, left) => {
    const app = await openAll();
    await app.keep(() => app.save(change));
    afterTheSave(app, () => gone(app));
    await app.storageBack();
    expect(told(app)).toMatchObject([saved()]);
    expect(await app.now()).toMatchObject({ name: 'Food', ...ALL, ...left });
  });

  it('and the app itself refuses to delete what the Budget now names', async () => {
    const app = await openAll();
    await act(() => app.save({ accountIds: [third.id], includedCategoryIds: cats(other) }));
    const { result } = renderHook(() => useDeleteAccount(), {
      wrapper: wrapperFor(app.database),
    });
    expect(
      await act(() => app.hooks().removeCategory.mutateAsync({ category: other })),
    ).toMatchObject({ kind: 'refused' });
    await act(async () => {
      await expect(result.current.mutateAsync({ account: third, primaryId: null })).rejects.toThrow(
        'Not deleted: the account is in use.',
      );
    });
  });
});

it.each<[string, string[], Gone]>([
  ['deleted', [other.id], drop('categories', other.id)],
  [
    'merged',
    [target.id],
    (app) =>
      app.db.transaction([
        {
          sql: 'UPDATE budgets SET included_category_ids = ?',
          params: [JSON.stringify([target.id])],
        },
        { sql: 'DELETE FROM categories WHERE id = ?', params: [other.id] },
      ]),
  ],
])('a save sent again after a lost answer, its Category %s between', async (_name, left, gone) => {
  const app = await openAll();
  const run = app.db.transaction.bind(app.db);
  app.db.transaction = async (statements) => {
    app.db.transaction = run;
    await run(statements);
    throw new Error('answer lost');
  };
  await act(async () => {
    await expect(app.save({ includedCategoryIds: cats(other) })).rejects.toThrow('Not saved yet');
  });
  await gone(app);
  await app.storageBack();
  expect(told(app)).toMatchObject([{ kind: 'saved' }]);
  expect(await app.now()).toMatchObject({ name: 'Food', includedCategoryIds: left });
});
