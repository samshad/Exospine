import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { Statement } from '@/db';
import type { AccountId, BookId, CategoryId, CivilDate, CurrencyCode, EntryId } from '@/domain';
import type { MinorUnits } from '@/domain';
import { moneyText } from '@/test/money-text';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const BUSINESS: Statement = {
  sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
    VALUES ('biz', 'Acme', 'business', 0, 0)`,
};
// A second Business Book keeps a single-Book scope offered by the switcher.
const BUSINESS_TWO: Statement = {
  sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
    VALUES ('biz2', 'Beta', 'business', 0, 0)`,
};
const BIZ_ACCOUNT: Statement = accountStatement(
  testAccount({
    id: 'bacc' as AccountId,
    name: 'Acme Chequing',
    last4: '1234',
    defaultBookId: 'biz' as BookId,
  }),
);

let n = 0;
function made(over: Parameters<typeof testEntry>[0]) {
  n += 1;
  return testEntry({
    id: `e${String(n)}` as EntryId,
    occurredOn: '2026-12-10' as CivilDate,
    ...over,
  });
}
const salary = (amount: number, over = {}) =>
  made({
    categoryId: 'cat-salary' as CategoryId,
    direction: 'inflow',
    amount: amount as MinorUnits,
    ...over,
  });
const spend = (amount: number, over = {}) => made({ amount: amount as MinorUnits, ...over });

beforeEach(() => {
  window.sessionStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-13T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

function open(entries: ReturnType<typeof made>[], extra: Statement[] = []) {
  return renderApp({ path: '/overview', seed: [...ONBOARDED, ...extra, ...entrySeed(entries)] });
}

describe('Overview cash flow', () => {
  it('shows the month title, one row per currency and a signed Net', async () => {
    open([
      salary(500000),
      spend(120000),
      spend(5000, { currency: 'USD' as CurrencyCode }),
      spend(1000, { occurredOn: '2026-11-30' as CivilDate }),
    ]);
    const card = await screen.findByRole('region', { name: 'December cash flow' });
    const rows = await within(card).findAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('CAD');
    expect(rows[0]).toHaveTextContent(moneyText('+$3,800.00 CAD'));
    expect(rows[1]).toHaveTextContent('USD');
    expect(rows[1]).toHaveTextContent(moneyText('−$50.00 USD'));
  });

  it('leaves out Transfers, Balance Corrections and a correction-only currency', async () => {
    open([
      spend(2500),
      made({ kind: 'transfer', categoryId: null, transferGroup: 'g', amount: 90000 as MinorUnits }),
      made({
        kind: 'balance-correction',
        categoryId: null,
        amount: 7700 as MinorUnits,
        direction: 'inflow',
      }),
      made({
        kind: 'balance-correction',
        categoryId: null,
        currency: 'EUR' as CurrencyCode,
        amount: 4200 as MinorUnits,
      }),
    ]);
    const card = await screen.findByRole('region', { name: 'December cash flow' });
    const rows = await within(card).findAllByRole('listitem');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent(moneyText('−$25.00 CAD'));
    expect(card).not.toHaveTextContent('EUR');
  });

  it('follows the Book scope', async () => {
    open(
      [spend(3000), spend(900, { bookId: 'biz' as BookId, accountId: 'bacc' as AccountId })],
      [BUSINESS, BUSINESS_TWO, BIZ_ACCOUNT],
    );
    await screen.findByRole('region', { name: 'December cash flow' });
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'biz' as BookId } });
    });
    const card = screen.getByRole('region', { name: 'December cash flow' });
    await waitFor(() => {
      expect(card).toHaveTextContent(moneyText('−$9.00 CAD'));
    });
  });

  it('opens Entries filtered to the month, the Side and the currency', async () => {
    open([salary(500000), spend(120000)]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const card = await screen.findByRole('region', { name: 'December cash flow' });
    const income = await within(card).findByRole('link', { name: /^Income/ });
    expect(income).toHaveAttribute(
      'href',
      '/entries?from=2026-12-01&to=2026-12-31&side=income&cur=CAD',
    );
    expect(within(card).getByRole('link', { name: /^Expense/ })).toHaveAttribute(
      'href',
      '/entries?from=2026-12-01&to=2026-12-31&side=expense&cur=CAD',
    );
    await user.click(income);
    expect(await screen.findByRole('heading', { name: 'Entries' })).toBeInTheDocument();
  });

  it('says so when this month has no entries', async () => {
    open([spend(1000, { occurredOn: '2026-10-05' as CivilDate })]);
    expect(await screen.findByText('No income or spending this month.')).toBeInTheDocument();
  });

  it('does not say there are no entries when this month has only a Transfer', async () => {
    open([
      made({ kind: 'transfer', categoryId: null, transferGroup: 'g', amount: 50000 as MinorUnits }),
    ]);
    expect(await screen.findByText('No income or spending this month.')).toBeInTheDocument();
  });

  it('opens on Income vs spending with the rows under the toggle', async () => {
    open([salary(500000), spend(120000)]);
    const card = await screen.findByRole('region', { name: 'December cash flow' });
    expect(within(card).getByRole('group', { name: 'Cash flow view' })).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Income vs spending' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(card).getByRole('button', { name: 'Daily' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(await within(card).findAllByRole('listitem')).toHaveLength(1);
  });

  it('shows the Daily view when picked and keeps the choice for the session', async () => {
    open([salary(500000), spend(120000)]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const card = await screen.findByRole('region', { name: 'December cash flow' });
    await user.click(await within(card).findByRole('button', { name: 'Daily' }));
    expect(
      await within(card).findByRole('group', { name: 'December cash flow (CAD)' }),
    ).toBeVisible();
    expect(within(card).queryByRole('link', { name: /^Income/ })).toBeNull();

    cleanup();
    open([salary(500000), spend(120000)]);
    const again = await screen.findByRole('region', { name: 'December cash flow' });
    expect(within(again).getByRole('button', { name: 'Daily' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(within(again).getByRole('button', { name: 'Income vs spending' }));
    cleanup();
    open([salary(500000)]);
    const reset = await screen.findByRole('region', { name: 'December cash flow' });
    expect(within(reset).getByRole('button', { name: 'Income vs spending' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('says so in the Daily view too when this month has no entries', async () => {
    window.sessionStorage.setItem('overview-cash-flow:view', '"daily"');
    open([spend(1000, { occurredOn: '2026-10-05' as CivilDate })]);
    expect(await screen.findByText('No income or spending this month.')).toBeInTheDocument();
  });
});
