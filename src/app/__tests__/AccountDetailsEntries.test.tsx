import type { Statement } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry, testTransfer } from '@/db/testing';
import type { AccountId, CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { moneyText } from '@/test/money-text';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

function account(id: string, name: string): Statement {
  return accountStatement(testAccount({ id: id as AccountId, name }));
}

function transferSeed(
  group: string,
  fromId: string,
  toId: string,
  amount: number,
  date: string,
  title = '',
): Statement[] {
  return entrySeed(
    testTransfer(group, fromId as AccountId, toId as AccountId, {
      amount: amount as MinorUnits,
      occurredOn: date as CivilDate,
      title,
    }),
  );
}

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Account details Entries', () => {
  it('shows "No entries found" when the period has no entries', async () => {
    renderApp({
      path: '/accounts/chq',
      seed: [...ONBOARDED, account('chq', 'Chequing')],
    });
    const region = await screen.findByRole('region', { name: 'Entries' });
    expect(await within(region).findByText('No entries found')).toBeInTheDocument();
  });

  it('groups entries by day with Net: including Transfers and Balance Corrections', async () => {
    renderApp({
      path: '/accounts/chq',
      seed: [
        ...ONBOARDED,
        account('chq', 'Chequing'),
        account('sav', 'Savings'),
        ...entrySeed([
          testEntry({
            id: 'e-today-in' as EntryId,
            accountId: 'chq' as AccountId,
            amount: 10000 as MinorUnits,
            occurredOn: '2026-12-12' as CivilDate,
            direction: 'inflow',
            categoryId: 'cat-salary' as CategoryId,
            title: 'Paycheque',
          }),
          testEntry({
            id: 'e-yest-corr' as EntryId,
            accountId: 'chq' as AccountId,
            kind: 'balance-correction',
            amount: 500 as MinorUnits,
            occurredOn: '2026-12-11' as CivilDate,
            direction: 'inflow',
            categoryId: null,
            title: 'Counted cash',
          }),
          testEntry({
            id: 'e-older-out' as EntryId,
            accountId: 'chq' as AccountId,
            amount: 2500 as MinorUnits,
            occurredOn: '2026-12-09' as CivilDate,
            direction: 'outflow',
            categoryId: 'cat-groceries' as CategoryId,
            title: 'Supermarket',
          }),
        ]),
        ...transferSeed('tg-1', 'chq', 'sav', 4000, '2026-12-12'),
      ],
    });

    const region = await screen.findByRole('region', { name: 'Entries' });
    expect(await within(region).findByText('Today · Dec 12')).toBeInTheDocument();
    expect(within(region).getByText(moneyText('+$60.00 CAD'))).toBeInTheDocument();
    expect(within(region).getByText('Yesterday · Dec 11')).toBeInTheDocument();
    expect(within(region).getAllByText(moneyText('+$5.00 CAD')).length).toBeGreaterThan(0);
    expect(within(region).getByText('Dec 9, 2026')).toBeInTheDocument();
    expect(within(region).getAllByText(moneyText('−$25.00 CAD')).length).toBeGreaterThan(0);
    expect(within(region).getByText('Balance correction')).toBeInTheDocument();
    expect(within(region).getByText('Transfer')).toBeInTheDocument();
    expect(within(region).getByText(moneyText('−$40.00 CAD'))).toBeInTheDocument();
    expect((await within(region).findAllByText('Savings')).length).toBeGreaterThan(0);

    // Tapping a row opens the Entry editor
    await userEvent.click(within(region).getByRole('button', { name: /Supermarket/ }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('filters Entries when tapping a Category row and clears with "Clear filter"', async () => {
    renderApp({
      path: '/accounts/chq',
      seed: [
        ...ONBOARDED,
        account('chq', 'Chequing'),
        ...entrySeed([
          testEntry({
            id: 'e-groc' as EntryId,
            accountId: 'chq' as AccountId,
            amount: 6000 as MinorUnits,
            occurredOn: '2026-12-12' as CivilDate,
            direction: 'outflow',
            categoryId: 'cat-groceries' as CategoryId,
            title: 'Weekly groceries',
          }),
          testEntry({
            id: 'e-bus' as EntryId,
            accountId: 'chq' as AccountId,
            amount: 2000 as MinorUnits,
            occurredOn: '2026-12-11' as CivilDate,
            direction: 'outflow',
            categoryId: 'cat-transport' as CategoryId,
            title: 'Bus pass',
          }),
        ]),
      ],
    });

    const categoriesRegion = await screen.findByRole('region', { name: 'Categories' });
    const entriesRegion = await screen.findByRole('region', { name: 'Entries' });
    expect(await within(entriesRegion).findByText('Weekly groceries')).toBeInTheDocument();
    expect(within(entriesRegion).getByText('Bus pass')).toBeInTheDocument();
    expect(
      within(entriesRegion).queryByRole('button', { name: 'Clear filter' }),
    ).not.toBeInTheDocument();

    const groceriesButton = await within(categoriesRegion).findByRole('button', {
      name: /Groceries/,
    });
    await userEvent.click(groceriesButton);

    expect(groceriesButton).toHaveAttribute('aria-pressed', 'true');
    expect(within(entriesRegion).getByRole('button', { name: 'Clear filter' })).toBeInTheDocument();
    expect(within(entriesRegion).getByText('Weekly groceries')).toBeInTheDocument();
    expect(within(entriesRegion).queryByText('Bus pass')).not.toBeInTheDocument();

    await userEvent.click(within(entriesRegion).getByRole('button', { name: 'Clear filter' }));

    expect(
      within(entriesRegion).queryByRole('button', { name: 'Clear filter' }),
    ).not.toBeInTheDocument();
    expect(await within(entriesRegion).findByText('Bus pass')).toBeInTheDocument();
  });
});
