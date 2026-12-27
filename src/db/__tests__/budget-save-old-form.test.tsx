/** A Budget that counts all by now, saved from a form that was opened when it had picks (#738). */
import type { Budget } from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { from, into, third } from './account-merge-guard-setup';
import {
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
import { budget } from './category-merge-guard-setup';

type Lists = Partial<Budget>;
type Gone = (app: SaveApp) => Promise<unknown>;
const merged: Gone = (app) => app.mergeCategory();
const mergedAccount: Gone = (app) => app.mergeAccounts();
const saved = (...gone: string[]) => ({ kind: 'saved', gone });

/** The form was opened with `was`; then the Budget was set to count all, and a pick went. */
async function oldForm(was: Lists, gone: Gone) {
  const app = await openSave({ ...ALL, ...was });
  await app.db.transaction([
    {
      sql: `UPDATE budgets SET account_ids = '[]', included_category_ids = '[]',
        excluded_category_ids = '[]' WHERE id = ?`,
      params: [budget.id],
    },
  ]);
  await act(() => gone(app));
  expect(listsOf(await app.now())).toEqual(ALL);
  return app;
}

const heldBack: [string, Lists, Lists, Gone][] = [
  [
    '"Only selected", the added pick merged',
    { includedCategoryIds: cats(other) },
    { includedCategoryIds: cats(other, source) },
    merged,
  ],
  [
    '"Only selected", the added pick deleted',
    { includedCategoryIds: cats(other) },
    { includedCategoryIds: cats(other, target) },
    drop('categories', target.id),
  ],
  [
    '"All except", the added pick merged',
    { excludedCategoryIds: cats(other) },
    { excludedCategoryIds: cats(other, source) },
    merged,
  ],
  [
    'Accounts, the added pick merged',
    { accountIds: [third.id] },
    { accountIds: [third.id, from.id] },
    mergedAccount,
  ],
  // No pick was added: the lists are as the form was opened.
  [
    'only the name, one of two old picks gone',
    { includedCategoryIds: cats(other, source) },
    {},
    merged,
  ],
  ['only the name, the one old pick gone', { includedCategoryIds: cats(source) }, {}, merged],
];

describe('nothing is saved when a pick is gone and no added one is there', () => {
  it.each(heldBack)('waited for: %s', async (_name, was, change, gone) => {
    const app = await oldForm(was, gone);
    const before = await app.row();
    await act(async () => {
      await expect(app.save(change)).rejects.toThrow('Not saved.');
    });
    expect(await app.row()).toEqual(before);
    expect(app.unsaved()).toBe(0);
  });

  it.each(heldBack)('kept: %s', async (_name, was, change, gone) => {
    const app = await oldForm(was, gone);
    const before = await app.row();
    await app.keep(() => app.save(change));
    await app.storageBack();
    expect(told(app)).toEqual([expect.objectContaining({ kind: 'not-saved' })]);
    expect(await app.row()).toEqual(before);
  });
});

const secondPick: [string, Lists, Lists, Lists, Gone, string][] = [
  [
    '"Only selected"',
    { includedCategoryIds: cats(other) },
    { includedCategoryIds: cats(other, source, target) },
    { includedCategoryIds: cats(target) },
    merged,
    'category',
  ],
  [
    '"All except"',
    { excludedCategoryIds: cats(other) },
    { excludedCategoryIds: cats(other, source, target) },
    { excludedCategoryIds: cats(target) },
    merged,
    'category',
  ],
  [
    'Accounts',
    { accountIds: [third.id] },
    { accountIds: [third.id, from.id, into.id] },
    { accountIds: [into.id] },
    mergedAccount,
    'account',
  ],
];

describe('a second added pick that is there is saved, and only that one', () => {
  it.each(secondPick)('waited for: %s', async (_name, was, change, left, gone, name) => {
    const app = await oldForm(was, gone);
    expect(await act(() => app.save(change))).toMatchObject(saved(name));
    expect(await app.now()).toMatchObject({ name: 'Food', ...ALL, ...left });
  });

  it.each(secondPick)('kept: %s', async (_name, was, change, left, gone, name) => {
    const app = await oldForm(was, gone);
    await app.keep(() => app.save(change));
    await app.storageBack();
    expect(told(app)).toMatchObject([saved(name)]);
    expect(await app.now()).toMatchObject({ name: 'Food', ...ALL, ...left });
  });
});

it('an old form whose picks are all there is saved as sent', async () => {
  const app = await oldForm({ includedCategoryIds: cats(other) }, merged);
  expect(await act(() => app.save())).toMatchObject(saved());
  expect(await app.now()).toMatchObject({ name: 'Food', includedCategoryIds: cats(other) });
});
