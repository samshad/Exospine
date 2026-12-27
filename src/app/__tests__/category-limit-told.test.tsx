/** What the screen tells of a Category Limit that was not saved, or could not be checked (#738). */
import { categorySeed, testCategory } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId, CategoryId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE, openKeptApp } from './helpers/kept-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const PETS = 'x-pets' as CategoryId;
const CHECK = 'SELECT NOT EXISTS (SELECT 1 FROM budget_category_limits';
const NOT_SAVED = "Couldn't save Zed Pets. Nothing was changed.";
const UNCHECKED = "Couldn't check if this was saved. Look at this page before you do it again.";
const dropPets = { sql: 'DELETE FROM categories WHERE id = ?', params: [PETS] };

/** The Category limits page of one Budget, up to the open dialog of "Zed Pets". */
async function openLimit(amount?: number) {
  const app = await openKeptApp('/plan/budgets/b-1/limits', [
    ...categorySeed([testCategory({ id: PETS, name: 'Zed Pets' })]),
    budgetStatement(testBudget({ id: 'b-1' as BudgetId, includedCategoryIds: [PETS] })),
    ...(amount === undefined
      ? []
      : [
          {
            sql: `INSERT INTO budget_category_limits
              (budget_id, category_id, limit_amount, limit_share, updated_at)
              VALUES ('b-1', ?, ?, NULL, 0)`,
            params: [PETS, amount],
          },
        ]),
  ]);
  await app.user.click(await screen.findByRole('button', { name: /Zed Pets/ }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Category limit' }));
  const save = async () => {
    await app.user.type(dialog.getByLabelText('Limit (CAD)'), '75');
    await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  };
  return { ...app, dialog, save };
}

const limits = (app: Awaited<ReturnType<typeof openLimit>>) =>
  app.query('SELECT limit_amount FROM budget_category_limits');

describe.each([
  ['on the page', false],
  ['with the page left', true],
])('a limit that waited, %s', (_name, left) => {
  it('names its Category when that is gone by the time it is written', async () => {
    const app = await openLimit();
    app.refuse();
    await app.save();
    await screen.findByText(KEPT_LINE);
    if (left) await app.go('/accounts');
    await app.meanwhile([dropPets]);
    await app.lookAgain();
    await app.mend();
    expect(await screen.findByText(NOT_SAVED)).toBeVisible();
    expect(screen.getAllByText(NOT_SAVED)).toHaveLength(1);
    expect(screen.queryByText('Saved.')).toBeNull();
    expect(await limits(app)).toEqual([]);
    expect(app.unsavedAtNextStart()).toBe('0');
  });
});

it('a limit that was not saved while this tab hands over is told by the next start', async () => {
  const app = await openLimit();
  app.refuse();
  await app.save();
  await screen.findByText(KEPT_LINE);
  await app.meanwhile([dropPets]);
  app.work();
  await app.finish();
  expect(app.unsavedAtNextStart()).toBe('1');
});

describe('a limit whose check keeps failing', () => {
  it('is told as not checked, alone', async () => {
    const app = await openLimit();
    app.failNext(Infinity, CHECK);
    await app.save();
    expect(await screen.findByText(UNCHECKED, {}, { timeout: 4000 })).toBeVisible();
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
    expect(screen.queryByText('Saved.')).toBeNull();
    expect(await limits(app)).toEqual([{ limit_amount: 7500 }]);
  });

  it('is told the same for the Undo of a removed limit', async () => {
    const app = await openLimit(7500);
    await app.user.click(app.dialog.getByRole('button', { name: 'Remove limit' }));
    const undo = await screen.findByRole('button', { name: 'Undo' });
    app.failNext(Infinity, CHECK);
    await app.user.click(undo);
    expect(await screen.findByText(UNCHECKED, {}, { timeout: 4000 })).toBeVisible();
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
    expect(await limits(app)).toEqual([{ limit_amount: 7500 }]);
  });
});
