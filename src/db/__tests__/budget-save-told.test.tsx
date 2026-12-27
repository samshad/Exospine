/** What a Budget save tells after a merge or a delete that it did not know of (#738). */
import type { Budget, CurrencyCode } from '@/domain';
import { utcMillis } from '@/domain';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import { act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { archiveBudgetStatement } from '../repositories/budgets-repository';
import { saveKeys } from '../save/save-keys';
import { failReads } from '../testing';
import { from, into, third } from './account-merge-guard-setup';
import {
  afterTheSave,
  cats,
  CHECK,
  FRESH,
  merges,
  mergeThenSave,
  openSave,
  other,
  saveBehindMerge,
  type SaveApp,
  source,
  target,
} from './budget-save-setup';
import { budget } from './category-merge-guard-setup';

const [[, mergeCategory], [, mergeAccounts]] = merges;
const EUR = { currency: 'EUR' as CurrencyCode };
const NOT_SAVED = { kind: 'not-saved' };
const saved = (...gone: string[]) => ({ kind: 'saved', gone });

/** What `onLate` heard, in order. */
const told = (app: SaveApp) =>
  app.onLate.mock.calls.map(([late]) => ('kind' in late ? late.kind : late.saved));
const drop = (id: string) => ({ sql: 'DELETE FROM categories WHERE id = ?', params: [id] });
const dropBudget = { sql: 'DELETE FROM budgets WHERE id = ?', params: [budget.id] };
const archive = (app: SaveApp) => () =>
  app.database.tracker.write(saveKeys.budgetAction('archive'), [
    archiveBudgetStatement(budget.id, utcMillis(Date.now())),
  ]);

const lists: [string, Partial<Budget>, Partial<Budget>, ReturnType<typeof saved>][] = [
  ['nothing was added or taken out', {}, {}, saved()],
  ['all that was added is there', {}, { includedCategoryIds: cats(source, other) }, saved()],
  [
    'the target was taken out: the first example',
    { includedCategoryIds: cats(source, target, other) },
    { includedCategoryIds: cats(source, other) },
    saved('category'),
  ],
  [
    'the stored list stays, as the way would empty it',
    { includedCategoryIds: cats(target, other) },
    { includedCategoryIds: cats(source) },
    saved('category'),
  ],
  [
    'the added Category is the one merged',
    { includedCategoryIds: cats(other) },
    { includedCategoryIds: cats(other, source) },
    saved('category'),
  ],
];

describe('a Budget save after a Category merge tells', () => {
  it.each(lists)('the same waited for and kept: %s', async (_name, stored, change, expected) => {
    const waited = await openSave(stored);
    expect(await saveBehindMerge(waited, mergeCategory, change)).toMatchObject(expected);
    expect(told(waited)).toEqual([]);
    const kept = await openSave(stored);
    await mergeThenSave(kept, mergeCategory, change);
    expect(told(kept)).toMatchObject([expected]);
    expect(kept.unsaved()).toBe(0);
  });
});

it('the second example: the source taken out while another one is gone too', async () => {
  const app = await openSave({ includedCategoryIds: cats(source, other, target) });
  await mergeThenSave(app, app.mergeOther, { includedCategoryIds: cats(other, target) });
  expect(told(app)).toMatchObject([saved('category')]);
  expect((await app.now()).includedCategoryIds).toEqual([target.id]);
});

it('tells of an Account and of a Category, each by its own list', async () => {
  const app = await openSave({ accountIds: [third.id], includedCategoryIds: cats(other) });
  await mergeThenSave(app, mergeAccounts, { accountIds: [third.id, from.id] });
  expect(told(app)).toMatchObject([saved('account')]);
  await act(mergeCategory.bind(null, app));
  const both = await act(() =>
    app.save({ accountIds: [third.id, from.id], includedCategoryIds: cats(other, source) }),
  );
  expect(both).toMatchObject(saved('account', 'category'));
  expect((await app.now()).accountIds).not.toContain(into.id);
});

describe('a kept Budget save that was held back', () => {
  it.each([
    ['with the editor open', false],
    ['with the editor closed', true],
  ])('is told once as not saved, %s', async (_name, left) => {
    const app = await openSave();
    await app.keep(app.mergeCategory);
    await app.keep(() => app.save(EUR));
    if (left) app.leave();
    await app.storageBack();
    expect(told(app)).toEqual([expect.objectContaining(NOT_SAVED)]);
    expect((await app.now()).name).toBe(budget.name);
  });

  it('is told for a new Budget too', async () => {
    const app = await openSave();
    await app.keep(app.mergeCategory);
    await app.keep(() => app.create());
    await app.storageBack();
    expect(told(app)).toEqual([expect.objectContaining(NOT_SAVED)]);
    expect(await app.fresh()).toBeNull();
  });

  it('is told when the Budget was archived behind it', async () => {
    const app = await openSave();
    await app.keep(app.mergeCategory);
    await app.keep(() => app.save(EUR));
    app.disk.failing = true;
    await new Promise((go) => setTimeout(go, 5));
    await act(archive(app));
    app.disk.failing = false;
    await app.storageBack();
    expect((await app.now()).isArchived).toBe(true);
    expect(told(app)).toEqual([expect.objectContaining(NOT_SAVED)]);
  });
});

describe('a whole Budget save is told as saved', () => {
  const later: [string, (app: SaveApp) => Promise<unknown>][] = [
    ['merged', (app) => app.mergeCategory()],
    ['archived', (app) => archive(app)()],
    ['deleted', (app) => app.db.transaction([dropBudget])],
  ];
  it.each(later)('though the Budget was %s before the check', async (_name, change) => {
    const app = await openSave();
    afterTheSave(app, () => change(app));
    expect(
      await act(() => app.save({ ...EUR, includedCategoryIds: cats(source, other) })),
    ).toMatchObject(saved());
    expect(app.unsaved()).toBe(0);
  });

  it('though the new Budget was deleted before the check', async () => {
    const app = await openSave();
    afterTheSave(app, () =>
      app.db.transaction([
        { sql: 'DELETE FROM budgets WHERE id = ?', params: [FRESH] },
        {
          sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at)
            VALUES ('m', 'budgets', ?, ?)`,
          params: [FRESH, Date.now() + 1],
        },
      ]),
    );
    expect(await act(() => app.create())).toMatchObject(saved());
  });
});

describe('a check that fails', () => {
  it('is an error for a press that waits, and the save stands', async () => {
    const app = await openSave();
    failReads(app.database.client, CHECK, Infinity);
    await act(async () => {
      await expect(app.save()).rejects.toBeInstanceOf(UncheckedSaveError);
    });
    expect((await app.now()).name).toBe('Food');
    expect(told(app)).toEqual([]);
  });

  it('goes on for a kept save, and the result is still told', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const app = await openSave();
      await app.keep(app.mergeCategory);
      await app.keep(() => app.save(EUR));
      failReads(app.database.client, CHECK, 3);
      await act(() => app.database.tracker.flush());
      await act(() => vi.advanceTimersByTimeAsync(3000));
      expect(told(app)).toEqual(['unchecked']);
      await act(() => vi.advanceTimersByTimeAsync(31_000));
      expect(told(app)).toEqual(['unchecked', expect.objectContaining(NOT_SAVED)]);
      expect(app.unsaved()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

it('of two kept presses only the newer is stored and told', async () => {
  const app = await openSave();
  await app.keep(app.mergeCategory);
  await app.keep(() => app.save(EUR));
  await app.keep(() => app.save({ name: 'Newer' }));
  await app.storageBack();
  expect(told(app)).toMatchObject([saved()]);
  expect(await app.now()).toMatchObject({ name: 'Newer', currency: budget.currency });
});

it('a save sent again after a lost answer gives the same row and is told once', async () => {
  const app = await openSave({ includedCategoryIds: cats(other) });
  await act(app.mergeCategory);
  const run = app.db.transaction.bind(app.db);
  app.db.transaction = async (statements) => {
    app.db.transaction = run;
    await run(statements);
    throw new Error('answer lost');
  };
  await act(async () => {
    await expect(app.save({ includedCategoryIds: cats(other, source) })).rejects.toThrow(
      'Not saved yet',
    );
  });
  const [first] = await app.row();
  await app.storageBack();
  const [second] = await app.row();
  expect({ ...second, updated_at: 0 }).toEqual({ ...first, updated_at: 0 });
  expect((await app.now()).includedCategoryIds).toEqual([other.id]);
  expect(told(app)).toMatchObject([saved('category')]);
});

it('a deleted Category that was added is told', async () => {
  const app = await openSave();
  await app.db.transaction([drop(other.id)]);
  expect(await act(() => app.save({ includedCategoryIds: cats(source, other) }))).toMatchObject(
    saved('category'),
  );
});

it('"Use here" in another tab leaves the kept save unsaved and tells nothing', async () => {
  const app = await openSave();
  await app.keep(() => app.save());
  act(() => {
    app.database.tracker.stop();
  });
  await new Promise((go) => setTimeout(go, 20));
  expect(told(app)).toEqual([]);
  expect((await app.now()).name).toBe(budget.name);
});
