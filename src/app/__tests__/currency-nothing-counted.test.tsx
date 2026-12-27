import {
  accountStatement,
  entrySeed,
  loanRow,
  loanStatement,
  testAccount,
  testEntry,
  testLoan,
} from '@/db/testing';
import type {
  AccountId,
  CivilDate,
  CurrencyCode,
  Entry,
  EntryId,
  LoanId,
  MinorUnits,
} from '@/domain';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay } from './helpers/summary-screen';

const USD = 'USD' as CurrencyCode;
const DOLLARS = 'acc-usd' as AccountId;
const LOAN = 'loan-usd' as LoanId;
const inDollars = { accountId: DOLLARS, currency: USD };
const row = (id: string, amount: number, over: Partial<Entry> = {}) =>
  testEntry({
    id: id as EntryId,
    title: id,
    occurredOn: '2026-12-03' as CivilDate,
    amount: amount as MinorUnits,
    ...over,
  });

const PRINCIPAL = loanRow('lent', LOAN, 'loan-principal', 50000, inDollars);
const PAID_BACK = loanRow('back', LOAN, 'loan-payment', 10000, {
  ...inDollars,
  direction: 'inflow',
});
const CORRECTION = row('Opening', 50000, {
  ...inDollars,
  kind: 'balance-correction',
  categoryId: null,
  direction: 'inflow',
});
/** Bought and given back in full: the money truly moved, and its total is zero. */
const RETURNED = [
  row('Shoes', 8000, inDollars),
  row('Shoes back', 8000, { ...inDollars, direction: 'inflow' }),
];

const seed = (entries: readonly Entry[]) => [
  ...ONBOARDED,
  accountStatement(testAccount({ id: DOLLARS, name: 'Dollars', currency: USD })),
  loanStatement(testLoan({ id: LOAN, name: 'Sam', currency: USD })),
  ...entrySeed([row('Food', 1500), ...entries]),
];

/** The currencies a screen has a block for. */
const regions = () =>
  screen
    .queryAllByRole('region', { name: /^(CAD|USD)$/u })
    .map((r) => r.getAttribute('aria-label'));
/** Breakdown names its currencies only when it shows more than one, over the tiles and the rows. */
const headings = () => {
  const named = screen.queryAllByRole('heading', { level: 3, name: /^(CAD|USD)$/u });
  if (named.length > 0) return [...new Set(named.map((h) => h.textContent))];
  return screen.queryAllByText('Net').length > 0 ? ['CAD'] : [];
};
/** Overview names a currency only in the addresses of its Income and Expense links. */
const cashFlow = () =>
  screen
    .queryAllByRole('link', { name: /^Expense/u })
    .map((link) => /[?&]cur=([A-Z]{3})/u.exec(link.getAttribute('href') ?? '')?.[1]);

const OVERVIEW = ['Overview', '/overview', cashFlow] as const;
const SUMMARY = ['Summary', '/reports/summary', regions] as const;
const BREAKDOWN = [
  'Breakdown',
  '/reports/custom?period=rp-this-month&view=breakdown',
  headings,
] as const;
const COMPARE = ['Compare', '/reports/custom?period=rp-this-month&view=compare', regions] as const;

beforeEach(() => {
  startSummaryDay();
});
afterEach(endSummaryDay);

describe('A currency with nothing that counts as Income or Expense (#700)', () => {
  it('Summary keeps the block of such a Loan, for what is still lent', async () => {
    renderApp({ path: '/reports/summary', seed: seed([PRINCIPAL, PAID_BACK]) });
    expect(await screen.findByRole('region', { name: 'USD' })).toHaveTextContent('400.00');
  });

  it.each([OVERVIEW, BREAKDOWN, COMPARE])(
    '%s has no row for a currency with only a Loan lent and paid back without a Category',
    async (_name, path, shown) => {
      renderApp({ path, seed: seed([PRINCIPAL, PAID_BACK]) });
      await waitFor(() => {
        expect(shown()).toContain('CAD');
      });
      expect(shown()).toEqual(['CAD']);
    },
  );

  it('Entries lists such rows with no totals line under the filter', async () => {
    renderApp({ path: '/entries?cur=USD', seed: seed([PRINCIPAL, PAID_BACK]) });
    expect(await screen.findByRole('button', { name: /500\.00/u })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /100\.00/u })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Summary' })).not.toBeInTheDocument();
    expect(screen.queryByRole('status', { name: /loading/iu })).not.toBeInTheDocument();
  });

  it('Summary says so for a period with only Entries without a Category', async () => {
    const bare = row('Imported', 1500, { categoryId: null });
    renderApp({ path: '/reports/summary', seed: [...ONBOARDED, ...entrySeed([bare])] });
    const says = 'No income or expenses for these Accounts in this period.';
    expect(await screen.findByText(says)).toBeInTheDocument();
    expect(regions()).toEqual([]);
  });

  it('Overview draws no Daily chart for such a currency', async () => {
    window.sessionStorage.setItem('overview-cash-flow:view', '"daily"');
    renderApp({ path: '/overview', seed: seed([PRINCIPAL, PAID_BACK]) });
    const charts = await screen.findAllByRole('group', { name: /cash flow \(/u });
    expect(charts.map((c) => c.getAttribute('aria-label'))).toEqual(['December cash flow (CAD)']);
  });

  it('the Monthly Ledger lists such rows with no totals line', async () => {
    const onlyLoan = [
      accountStatement(testAccount({ id: DOLLARS, name: 'Dollars', currency: USD })),
      loanStatement(testLoan({ id: LOAN, name: 'Sam', currency: USD })),
      ...entrySeed([PRINCIPAL, PAID_BACK]),
    ];
    renderApp({ path: '/reports?month=2026-12', seed: [...ONBOARDED, ...onlyLoan] });
    expect(await screen.findByRole('table')).toHaveTextContent('500.00');
    expect(screen.getByRole('heading', { name: /\(2 entries\)/u })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Summary' })).not.toBeInTheDocument();
  });

  it.each([OVERVIEW, SUMMARY, BREAKDOWN, COMPARE])(
    '%s has no row for a currency with only a Balance Correction',
    async (_name, path, shown) => {
      renderApp({ path, seed: seed([CORRECTION]) });
      await waitFor(() => {
        expect(shown()).toContain('CAD');
      });
      expect(shown()).toEqual(['CAD']);
    },
  );

  it.each([OVERVIEW, SUMMARY, BREAKDOWN, COMPARE])(
    '%s keeps a currency whose money went out and came back to zero',
    async (_name, path, shown) => {
      renderApp({ path, seed: seed(RETURNED) });
      await waitFor(() => {
        expect(shown()).toEqual(['CAD', 'USD']);
      });
    },
  );
});
