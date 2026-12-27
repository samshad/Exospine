/**
 * A kept save that landed is still waited for while its check fails: the Save Tracker holds no
 * change by then, so the locked form counts none (#700).
 */
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectKept, openKeptApp } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

const CHECK = 'EXISTS (SELECT 1 FROM delete_markers';
const ZERO = /0 changes not saved/;

let opened: Awaited<ReturnType<typeof openKeptApp>> | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const inside = () => within(screen.getByRole('dialog', { name: 'Edit budget' }));

/** A renamed Budget, saved while storage refuses, then written while its check gets no answer. */
async function landedUnchecked() {
  const app = await openKeptApp('/plan/budgets', [
    budgetStatement(testBudget({ id: 'b-1' as BudgetId, name: 'Food' })),
  ]);
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  await app.go('/plan/budgets/b-1/edit');
  await screen.findByRole('dialog', { name: 'Edit budget' });
  const name = await inside().findByLabelText('Budget name');
  await app.user.clear(name);
  await app.user.type(name, 'Zed Food');
  app.refuse();
  await app.user.click(inside().getByRole('button', { name: 'Save' }));
  await app.settle();
  await expectKept('Edit budget', 'Save');
  app.failNext(Infinity, CHECK);
  await app.mend();
  expect(await app.query('SELECT name FROM budgets')).toEqual([{ name: 'Zed Food' }]);
  expect(app.unsaved()).toBe(0);
  return app;
}

function expectLockedWithNoLine() {
  expect(inside().queryByText(ZERO)).toBeNull();
  expect(inside().getByRole('button', { name: 'Save' })).toBeDisabled();
  expect(inside().getByRole('button', { name: 'Cancel' })).toBeEnabled();
}

describe('A kept save that landed and waits for its check', () => {
  it('counts no change in the form, which stays locked and keeps the focus', async () => {
    await landedUnchecked();
    expectLockedWithNoLine();
    expect(inside().getByRole('status')).toHaveFocus();
  });

  it('counts no change in the form opened again', async () => {
    const app = await landedUnchecked();
    await app.user.click(inside().getByRole('button', { name: 'Cancel' }));
    await app.settle();
    await app.go('/plan/budgets/b-1/edit');
    await screen.findByRole('dialog', { name: 'Edit budget' });
    await inside().findByLabelText('Budget name');
    await app.settle();
    expectLockedWithNoLine();
  });
});
