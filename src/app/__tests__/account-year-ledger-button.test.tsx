import type { Statement } from '@/db';
import { accountStatement, testAccount } from '@/db/testing';
import type { AccountId } from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SEED: Statement[] = [
  ...ONBOARDED,
  accountStatement(testAccount({ id: 'sav' as AccountId, name: 'Savings' })),
  accountStatement(testAccount({ id: 'old' as AccountId, name: 'Old card', isClosed: true })),
];

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

/** The action links of the Account details page, in order. */
function actionLinks(): string[] {
  const row = screen.getByRole('link', { name: 'Year ledger' }).parentElement;
  if (row === null) throw new Error('The action row is missing');
  return within(row)
    .getAllByRole('link')
    .map((link) => link.textContent);
}

async function expectYearLedgerOf(name: string) {
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Account Year Ledger' }),
  ).toBeInTheDocument();
  expect(await screen.findByRole('combobox', { name: 'Select Account' })).toHaveTextContent(name);
}

describe('"Year ledger" on Account details', () => {
  it('sits second, after "Edit account", and opens the open Account’s Year ledger page', async () => {
    const { router } = renderApp({ path: '/accounts/sav', seed: SEED });
    await screen.findByRole('heading', { level: 1, name: 'Savings' });
    expect(actionLinks().slice(0, 2)).toEqual(['Edit account', 'Year ledger']);
    await userEvent.click(screen.getByRole('link', { name: 'Year ledger' }));
    expect(router.state.location.pathname).toBe('/accounts/sav/year-ledger');
    await expectYearLedgerOf('Savings');
  });

  it('sits second, after "Account info", on a closed Account and opens its Year ledger page', async () => {
    const { router } = renderApp({ path: '/accounts/old', seed: SEED });
    await screen.findByRole('heading', { level: 1, name: 'Old card' });
    expect(actionLinks()).toEqual(['Account info', 'Year ledger']);
    await userEvent.click(screen.getByRole('link', { name: 'Year ledger' }));
    expect(router.state.location.pathname).toBe('/accounts/old/year-ledger');
    await expectYearLedgerOf('Old card');
  });
});

describe('"Year Ledger" on the Accounts list card', () => {
  it('sits after "View Entries" on open and closed cards and opens that Account’s Year ledger page', async () => {
    const { router } = renderApp({ path: '/accounts', seed: SEED });
    for (const name of ['Savings', 'Old card']) {
      const card = (await screen.findByRole('heading', { name })).closest('li');
      if (card === null) throw new Error('The card is missing');
      const labels = within(card)
        .getAllByRole('link')
        .map((link) => link.textContent);
      expect(labels.slice(1, 3)).toEqual(['View Entries', 'Year Ledger']);
    }
    const savings = (await screen.findByRole('heading', { name: 'Savings' })).closest('li');
    if (savings === null) throw new Error('The card is missing');
    await userEvent.click(within(savings).getByRole('link', { name: 'Year Ledger' }));
    expect(router.state.location.pathname).toBe('/accounts/sav/year-ledger');
    await expectYearLedgerOf('Savings');
  });
});
