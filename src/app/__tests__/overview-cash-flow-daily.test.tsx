import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { Statement } from '@/db';
import type { BookId, CategoryId, CivilDate, CurrencyCode, EntryId, MinorUnits } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { huge, TOO_LARGE } from './helpers/too-large-data';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  window.sessionStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-13T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

let n = 0;
function made(over: Parameters<typeof testEntry>[0]) {
  n += 1;
  return testEntry({
    id: `d${String(n)}` as EntryId,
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

const DAILY = () => {
  window.sessionStorage.setItem('overview-cash-flow:view', '"daily"');
};

function openDaily(entries: ReturnType<typeof made>[]) {
  DAILY();
  const rendered = renderApp({ path: '/overview', seed: [...ONBOARDED, ...entrySeed(entries)] });
  return { ...rendered, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

const DAY_READ = /e\.occurred_on AS day/;

describe('Overview cash flow, Daily view', () => {
  it('draws one chart per currency, Main Currency first, with Income and Spending in the legend', async () => {
    openDaily([salary(500000), spend(120000), spend(5000, { currency: 'USD' as CurrencyCode })]);
    const card = await screen.findByRole('region', { name: 'December cash flow' });
    const charts = await within(card).findAllByRole('group', { name: /^December cash flow \(/ });
    expect(charts.map((chart) => chart.getAttribute('aria-label'))).toEqual([
      'December cash flow (CAD)',
      'December cash flow (USD)',
    ]);
    expect(within(card).getAllByText('Income').length).toBeGreaterThan(0);
    expect(within(card).getAllByText('Spending').length).toBeGreaterThan(0);
  });

  it('gives a table with day, Income and Spending, Refunds netted and Transfers and Corrections left out', async () => {
    openDaily([
      salary(500000),
      spend(120000),
      spend(20000, { direction: 'inflow' }),
      made({ kind: 'transfer', categoryId: null, transferGroup: 'g', amount: 90000 as MinorUnits }),
      made({
        kind: 'balance-correction',
        categoryId: null,
        amount: 7700 as MinorUnits,
        direction: 'inflow',
      }),
    ]);
    const table = await screen.findByRole('table', { name: 'December cash flow (CAD)' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual(['Day', 'Income', 'Spending']);
    const tenth = within(table).getByRole('row', { name: /^10 / });
    expect(tenth).toHaveTextContent('$5,000.00 CAD');
    expect(tenth).toHaveTextContent('$1,000.00 CAD');
    expect(within(table).getAllByRole('row')).toHaveLength(32);
  });

  it('names a day by its full date and leaves zero days without a column to focus', async () => {
    openDaily([spend(120000)]);
    const chart = await screen.findByRole('group', { name: 'December cash flow (CAD)' });
    const columns = within(chart).getAllByRole('button');
    expect(columns).toHaveLength(1);
    expect(columns[0]).toHaveAccessibleName(
      'Thursday, December 10, 2026: Income $0.00 CAD, Spending $1,200.00 CAD',
    );
  });

  it('writes Too large to show in the table for a too-large day', async () => {
    openDaily([huge('big-a'), huge('big-b')]);
    const table = await screen.findByRole('table', { name: 'December cash flow (CAD)' });
    expect(
      within(table.querySelectorAll('tbody tr')[9] as HTMLElement).getByText(TOO_LARGE),
    ).toBeVisible();
  });

  it('reads the days only while Daily shows', async () => {
    const controlled = controlledStart([...ONBOARDED, ...entrySeed([spend(1000)])]);
    let dayReads = 0;
    // A read watcher: it counts the day reads and never fails one.
    controlled.control.failReads = Object.assign(/^$/, {
      test: (sql: string) => {
        if (sql.includes('e.occurred_on AS day')) dayReads += 1;
        return false;
      },
    });
    renderApp({ start: controlled.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const card = await screen.findByRole('region', { name: 'December cash flow' });
    expect(await within(card).findAllByRole('listitem')).toHaveLength(1);
    expect(dayReads).toBe(0);
    await user.click(within(card).getByRole('button', { name: 'Daily' }));
    await screen.findByRole('group', { name: 'December cash flow (CAD)' });
    expect(dayReads).toBeGreaterThan(0);
  });

  it('shows Could not load the Overview. for a failed daily read and Retry re-reads only that', async () => {
    DAILY();
    const controlled = controlledStart([...ONBOARDED, ...entrySeed([spend(1000)])]);
    controlled.control.failReads = DAY_READ;
    renderApp({ start: controlled.start });
    const message = await screen.findByText('Could not load the Overview.');
    const alert = message.closest('[role="alert"]');
    if (!(alert instanceof HTMLElement)) throw new Error('no alert');
    const totalsReads: string[] = [];
    // A read watcher: it records each totals read Retry makes and never fails one.
    controlled.control.failReads = Object.assign(/^$/, {
      test: (sql: string) => {
        if (sql.includes('AS category_kind')) totalsReads.push(sql);
        return false;
      },
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await act(async () => {
      await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    });
    expect(
      await screen.findByRole('group', { name: 'December cash flow (CAD)' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Could not load the Overview.')).toBeNull();
    // The month totals read did not fail, so Retry leaves it alone.
    expect(totalsReads.length).toBeGreaterThan(0);
    expect(totalsReads.every((sql) => sql.includes('e.occurred_on AS day'))).toBe(true);
  });

  it('follows the Book scope', async () => {
    const BUSINESS: Statement = {
      sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
        VALUES ('biz', 'Acme', 'business', 0, 0)`,
    };
    const BUSINESS_TWO: Statement = {
      sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
        VALUES ('biz2', 'Beta', 'business', 0, 0)`,
    };
    const BIZ_ACCOUNT: Statement = accountStatement(
      testAccount({
        id: 'bacc' as never,
        name: 'Acme Chequing',
        last4: '1234',
        defaultBookId: 'biz' as BookId,
      }),
    );
    DAILY();
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        BUSINESS,
        BUSINESS_TWO,
        BIZ_ACCOUNT,
        ...entrySeed([
          spend(3000),
          spend(900, { bookId: 'biz' as BookId, accountId: 'bacc' as never }),
        ]),
      ],
    });
    const { useBookScopeStore } = await import('../state/book-scope-store');
    await screen.findByRole('table', { name: 'December cash flow (CAD)' });
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'biz' as BookId } });
    });
    await waitFor(() => {
      const table = screen.getByRole('table', { name: 'December cash flow (CAD)' });
      expect(within(table).getByRole('row', { name: /^10 / })).toHaveTextContent('$9.00 CAD');
    });
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'all' } });
    });
  });
});
