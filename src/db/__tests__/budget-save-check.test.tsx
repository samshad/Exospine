/** The check after a Budget save reads what later changes left of the Budget, and must not mix them up (#738). */
import type { Budget, CurrencyCode } from '@/domain';
import { utcMillis } from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { updateBudgetStatement } from '../repositories/budgets-repository';
import { saveKeys } from '../save/save-keys';
import { from, into } from './account-merge-guard-setup';
import {
  afterTheSave,
  cats,
  merges,
  openSave,
  other,
  type SaveApp,
  source,
  target,
} from './budget-save-setup';
import { budget } from './category-merge-guard-setup';

const EUR = { currency: 'EUR' as CurrencyCode };
const told = (app: SaveApp) =>
  app.onLate.mock.calls.map(([late]) => ('kind' in late ? late.kind : late.saved));

it('tells of an added Category that was gone, though another merge came before the check', async () => {
  const app = await openSave({ includedCategoryIds: cats(target) });
  await act(app.mergeCategory);
  afterTheSave(app, app.mergeOn);
  expect(await act(() => app.save({ includedCategoryIds: cats(target, source) }))).toMatchObject({
    kind: 'saved',
    gone: ['category'],
  });
  expect((await app.now()).includedCategoryIds).toEqual([other.id]);
});

it('tells of a save held back, though another save gave the Budget a new name behind it', async () => {
  const app = await openSave();
  await app.keep(app.mergeCategory);
  await app.keep(() => app.save(EUR));
  app.disk.failing = true;
  await new Promise((go) => setTimeout(go, 5));
  const later = { ...budget, name: 'Later', includedCategoryIds: cats(target) };
  await act(() =>
    app.database.tracker.write(saveKeys.budgetAction('later'), [
      updateBudgetStatement(later, utcMillis(Date.now())),
    ]),
  );
  app.disk.failing = false;
  await app.storageBack();
  expect((await app.now()).name).toBe('Later');
  expect(told(app)).toMatchObject([{ kind: 'not-saved' }]);
});

const only = { includedCategoryIds: cats(source), excludedCategoryIds: [] };
const except = { includedCategoryIds: [], excludedCategoryIds: cats(source) };
const both = { accountIds: [from.id, into.id], includedCategoryIds: cats(source, target) };
const whole: [string, Partial<Budget>, Partial<Budget>][] = [
  ['the currency', {}, EUR],
  ['the Side', {}, { side: 'income' }],
  ['"Only selected" to "All except"', only, except],
  ['"All except" to "Only selected"', except, only],
  ['the currency, with the target in the list', both, EUR],
  [
    '"Only selected" to "All except", with the target in the list',
    both,
    { includedCategoryIds: [], excludedCategoryIds: cats(source, target) },
  ],
];

describe.each(merges)(
  'a whole Budget save, then a merge of a listed %s, is "Saved."',
  (kind, merge) => {
    it.each(whole)('when it changed %s', async (_name, stored, change) => {
      const app = await openSave(stored);
      afterTheSave(app, () => merge(app));
      expect(await act(() => app.save(change))).toMatchObject({ kind: 'saved', gone: [] });
      const after = await app.now();
      expect(after).toMatchObject({ name: 'Food', ...('currency' in change ? change : {}) });
      // A merge puts the target in the place of the source: one id is left, never an empty list.
      const ids = [...after.includedCategoryIds, ...after.excludedCategoryIds];
      expect(kind === 'Category' ? ids : after.accountIds).toHaveLength(1);
    });

    it('also when the Budget was stamped ahead of this clock', async () => {
      const app = await openSave();
      await app.db.transaction([
        { sql: 'UPDATE budgets SET updated_at = ?', params: [Date.now() + 1e7] },
      ]);
      afterTheSave(app, () => merge(app));
      expect(await act(() => app.save(EUR))).toMatchObject({ kind: 'saved', gone: [] });
    });
  },
);

it('a Budget that named a gone Account long before is saved as sent, with another currency too', async () => {
  const gone = ['gone'] as unknown as Budget['accountIds'];
  const app = await openSave({ accountIds: gone });
  expect(await act(() => app.save(EUR))).toMatchObject({ kind: 'saved', gone: [] });
  expect(await app.now()).toMatchObject({ ...EUR, accountIds: ['gone'] });
});

it('a new currency beside an Account that is gone saves nothing', async () => {
  const app = await openSave();
  await act(app.mergeAccounts);
  const before = await app.row();
  await act(async () => {
    await expect(app.save(EUR)).rejects.toThrow('Not saved.');
  });
  expect(await app.row()).toEqual(before);
});
