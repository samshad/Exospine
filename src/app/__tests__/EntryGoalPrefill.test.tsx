import { type Statement } from '@/db';
import { accountStatement, categorySeed, testAccount, testCategory } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, CategoryId, CurrencyCode, GoalId } from '@/domain';
import { holdEntryAmount } from '@/shared/lib/entry-amount';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  window.sessionStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const account = (id: string, name: string): Statement =>
  accountStatement(testAccount({ id: id as AccountId, name, currency: 'CAD' as CurrencyCode }));

const SEED = [
  ...ONBOARDED,
  account('chq', 'Chequing'),
  account('sav', 'Savings'),
  ...categorySeed([
    testCategory({ id: 'cat-pay' as CategoryId, name: 'Side income', kind: 'income' }),
    testCategory({ id: 'cat-food' as CategoryId, name: 'Groceries', kind: 'expense' }),
  ]),
  goalStatement(testGoal({ id: 'g-trip' as GoalId, name: 'Holiday' })),
  goalStatement(
    testGoal({
      id: 'g-yen' as GoalId,
      name: 'Tokyo',
      currency: 'JPY' as CurrencyCode,
      sortOrder: 1,
    }),
  ),
];

async function open(path: string) {
  renderApp({ path, start: memoryStart(SEED) });
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Amount');
  return dialog;
}

/** Opens the editor as a Goal button does: over Plan, with the amount held for the history state. */
async function openWithAmount(address: string, amountMinor: number) {
  const { router } = renderApp({ path: '/plan', start: memoryStart(SEED) });
  await screen.findByRole('group', { name: 'Holiday' });
  await act(() => router.navigate(address, { state: holdEntryAmount(amountMinor) }));
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Amount');
  return dialog;
}

describe('Goal prefill in the Entry editor', () => {
  it('opens an Entry with the Goal, amount, Account and Category (story 5)', async () => {
    const dialog = await openWithAmount(
      '/entries/new?goal=g-trip&account=chq&category=cat-pay',
      5000,
    );
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('50.00');
    expect(within(dialog).getByRole('combobox', { name: 'Account' })).toHaveTextContent('Chequing');
    expect(within(dialog).getByRole('button', { name: 'Side income' })).toBeVisible();
    expect(await within(dialog).findByRole('combobox', { name: 'Goal' })).toHaveTextContent(
      'Holiday',
    );
    expect(within(dialog).getByText('Contributing to: Holiday')).toBeVisible();
  });

  it('opens as Income with no Category when the last Contribution is on an expense Category', async () => {
    const dialog = await openWithAmount(
      '/entries/new?goal=g-trip&side=income&account=chq&category=cat-food',
      1000,
    );
    expect(within(dialog).getByRole('button', { name: 'Side income' })).toBeVisible();
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('10.00');
    expect(within(dialog).getByRole('combobox', { name: 'Account' })).toHaveTextContent('Chequing');
    expect(await within(dialog).findByRole('combobox', { name: 'Goal' })).toHaveTextContent(
      'Holiday',
    );
    expect(within(dialog).queryByRole('button', { name: 'Groceries' })).toBeNull();
  });

  it('opens a Transfer with From, To, amount and the Goal (story 5)', async () => {
    const dialog = await openWithAmount(
      '/entries/new?goal=g-trip&mode=transfer&from=chq&to=sav',
      1000,
    );
    expect(within(dialog).getByRole('combobox', { name: 'From' })).toHaveTextContent('Chequing');
    expect(within(dialog).getByRole('combobox', { name: 'To' })).toHaveTextContent('Savings');
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('10.00');
    expect(await within(dialog).findByRole('combobox', { name: 'Goal' })).toHaveTextContent(
      'Holiday',
    );
  });

  it('opens Transfer mode with From and To empty when there is no last Contribution (story 6)', async () => {
    const dialog = await open('/entries/new?goal=g-trip&mode=transfer');
    expect(within(dialog).queryByText('Category')).toBeNull();
    expect(within(dialog).getByRole('combobox', { name: 'From' })).not.toHaveTextContent(
      /Cash|Chequing|Savings/,
    );
    expect(within(dialog).getByRole('combobox', { name: 'To' })).not.toHaveTextContent(
      /Cash|Chequing|Savings/,
    );
    expect(await within(dialog).findByRole('combobox', { name: 'Goal' })).toHaveTextContent(
      'Holiday',
    );
  });

  it('leaves the amount empty on an Entry when the address has none (story 26)', async () => {
    const dialog = await open('/entries/new?goal=g-trip&account=chq&category=cat-pay');
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
    expect(within(dialog).getByRole('button', { name: 'Side income' })).toBeVisible();
    expect(await within(dialog).findByRole('combobox', { name: 'Goal' })).toHaveTextContent(
      'Holiday',
    );
  });

  it('leaves the amount empty on a Transfer when the address has none (story 26)', async () => {
    const dialog = await open('/entries/new?goal=g-trip&mode=transfer&from=chq&to=sav');
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
    expect(within(dialog).getByRole('combobox', { name: 'To' })).toHaveTextContent('Savings');
  });

  it('takes no amount from the address', async () => {
    const dialog = await open('/entries/new?goal=g-trip&amount=5000&account=chq&category=cat-pay');
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
  });

  it('reads the amount in the Goal currency when From is empty (JPY Goal, CAD Main Currency)', async () => {
    const dialog = await openWithAmount('/entries/new?goal=g-yen&mode=transfer', 1000);
    expect(await within(dialog).findByRole('combobox', { name: 'Goal' })).toHaveTextContent(
      'Tokyo',
    );
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('1000');
  });
});
