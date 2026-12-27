/** The kept app for the Goal currency tests: CAD and EUR Accounts and one Goal (#700). */
import { accountStatement, categorySeed, testAccount, testCategory } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, CategoryId, CurrencyCode, Goal } from '@/domain';
import { screen, within } from '@testing-library/react';
import { vi } from 'vitest';

import { openKeptApp } from './kept-app';
import { startClock } from './schedule-app';

export const ADD = '/entries/new?goal=goal-1&mode=transfer';
export const CHIP = 'Contributing to: Holiday';
export const REMOVED = /no longer fit this account/;
const EUR = 'EUR' as CurrencyCode;

let opened: Awaited<ReturnType<typeof openKeptApp>> | undefined;
export const startGoalClock = startClock;
export function stopGoalApp(): void {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
}

const account = (id: string, name: string, currency: string, sortOrder: number) =>
  accountStatement(
    testAccount({ id: id as AccountId, name, currency: currency as CurrencyCode, sortOrder }),
  );

export const seed = (goal: Partial<Goal> = { currency: EUR }) => [
  account('cad1', 'Wallet', 'CAD', 1),
  account('cad2', 'Savings', 'CAD', 2),
  account('eur1', 'Euro cash', 'EUR', 3),
  account('eur2', 'Euro savings', 'EUR', 4),
  goalStatement(testGoal(goal)),
  ...categorySeed([
    testCategory({ id: 'cat-pay' as CategoryId, name: 'Side income', kind: 'income' }),
  ]),
];

export async function start(rows = seed()) {
  const app = await openKeptApp('/settings', rows);
  opened = app;
  await screen.findByRole('heading', { name: 'Settings' });
  return app;
}

export async function open(path = ADD, goal?: Partial<Goal>, state?: unknown) {
  const app = await start(seed(goal));
  await app.go(path, state);
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Amount');
  await app.settle();
  const pick = async (field: string, option: string) => {
    await app.user.click(within(dialog).getByRole('combobox', { name: field }));
    await app.user.click(await screen.findByRole('option', { name: new RegExp(`^${option} ·`) }));
    await app.settle();
  };
  const save = async () => {
    await app.user.type(within(dialog).getByLabelText('Amount'), '50');
    await app.user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await app.settle();
  };
  return { ...app, dialog, pick, save };
}
