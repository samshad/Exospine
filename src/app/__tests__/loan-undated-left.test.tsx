/** The Loan page names the part of what is left that has no due date (#700). */
import { categorySeed, entrySeed, loanStatement, testCategory, testLoan } from '@/db/testing';
import type { StartupResult } from '@/db';
import type { CategoryId, CurrencyCode, Entry, Loan, LoanId } from '@/domain';
import { STORED } from '@/domain/loans/__tests__/loan-fault-fixtures';
import { moneyText } from '@/test/money-text';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loanRow } from './helpers/loan-seed';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const lid = 'l1' as LoanId;
const PATH = `/plan/loans/${lid}`;
const PLAN = {
  id: lid,
  planKind: 'installments',
  installmentCount: 4,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: '2027-01-01' as never,
} as const;
const UNDATED = `${moneyText('$100.00 CAD')} of what is left has no due date. Respread plans all of it.`;
/** The whole sentence as read, however the amount is marked up inside it. */
const sentence = (words: string) => (_: string, element: Element | null) =>
  element?.textContent === words;
const ANY_UNDATED = /has no due date/;
const BANNER = /nothing scheduled/;

// The Loan is Lent: its Principal is money out, and what is paid back is money in.
const posted = (id: string, kind: 'loan-principal' | 'loan-payment', amount: number) =>
  loanRow(id, lid, kind, amount, { direction: kind === 'loan-principal' ? 'outflow' : 'inflow' });
const waiting = (amount: number) =>
  loanRow('w1', lid, 'loan-payment', amount, {
    direction: 'inflow',
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: '2027-01-01' as never,
    dueOn: '2027-01-01' as never,
  });
/** 1000.00 lent and 750.00 paid back: 250.00 is left. */
const PAID = [posted('p1', 'loan-principal', 100000), posted('pay', 'loan-payment', 75000)];

const seedOf = (loan: Partial<Loan>, rows: readonly Entry[]) => [
  ...ONBOARDED,
  loanStatement(testLoan(loan)),
  ...entrySeed([...rows]),
];
const open = (rows: readonly Entry[], loan: Partial<Loan> = PLAN) =>
  renderApp({ path: PATH, seed: seedOf(loan, rows) });

/** The words both kinds of fault notice end their advice with. */
const NOTICE = /If the loan is (right|in)/;

/** The page has its heading and its Entries, and the waiting Installments are read. */
async function loaded() {
  await screen.findByRole('heading', { name: 'Loan to Sam' });
  await screen.findByText(/\d entr(y|ies)$/);
  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'Archive' })).toBeEnabled();
  });
  await new Promise((resolve) => setTimeout(resolve, 100));
}

describe('the part of a Loan with no due date', () => {
  it('is named where Respread is offered, without the ran-out banner', async () => {
    open([...PAID, waiting(15000)]);
    expect(await screen.findByText(sentence(UNDATED))).toBeVisible();
    expect(screen.getByRole('button', { name: 'Respread' })).toBeInTheDocument();
    expect(screen.queryByText(BANNER)).toBeNull();
  });

  it('is written as the Loan writes its currency', async () => {
    open(
      [...PAID, waiting(15000)].map((row) => ({ ...row, currency: 'JPY' as CurrencyCode })),
      {
        ...PLAN,
        currency: 'JPY' as CurrencyCode,
      },
    );
    // 100000 lent, 75000 paid and 15000 waiting, all whole yen.
    expect(
      await screen.findByText(
        sentence('¥10,000 JPY of what is left has no due date. Respread plans all of it.'),
      ),
    ).toBeVisible();
  });

  it.each([
    ['a full plan', [...PAID, waiting(25000)], PLAN],
    ['more waiting than is left', [...PAID, waiting(30000)], PLAN],
    ['a Flexible Loan', [...PAID, waiting(15000)], { id: lid }],
    ['a settled Loan', [...PAID, posted('rest', 'loan-payment', 25000), waiting(15000)], PLAN],
  ])('is not named on %s', async (_, rows, loan) => {
    open(rows, loan);
    await loaded();
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(screen.queryByText(ANY_UNDATED)).toBeNull();
  });

  it('is left to the ran-out banner when nothing waits', async () => {
    open(PAID);
    expect(await screen.findByText(BANNER)).toHaveTextContent(
      '$250.00 CAD left, nothing scheduled',
    );
    await loaded();
    expect(screen.queryByText(ANY_UNDATED)).toBeNull();
  });

  it('is not named beside a fault notice', async () => {
    // 1000.00 EUR left, the CAD payment not counting, and 750.00 waiting.
    const { loan, rows } = STORED.mixedCurrency;
    const repaid = testCategory({ id: 'repaid' as CategoryId, name: 'Repaid', kind: 'income' });
    renderApp({
      path: `/plan/loans/${loan.id}`,
      seed: [
        ...ONBOARDED,
        ...categorySeed([repaid]),
        loanStatement({ ...loan, countedCategoryId: repaid.id }),
        ...entrySeed([...rows]),
      ],
    });
    await screen.findByRole('status', { name: /^A payment of/ });
    await loaded();
    expect(screen.queryByText(ANY_UNDATED)).toBeNull();
  });

  it('goes once the Loan is respread', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open([...PAID, waiting(15000)]);
    await screen.findByText(sentence(UNDATED));
    await user.click(screen.getByRole('button', { name: 'Respread' }));
    expect(await screen.findByText('Installments respread')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByText(ANY_UNDATED)).toBeNull();
    });
    expect(screen.queryByText(BANNER)).toBeNull();
  });

  it('shows again after a reload, and Back leaves the untouched page', async () => {
    const boot = memoryStart(seedOf(PLAN, [...PAID, waiting(15000)]));
    let opened: Promise<StartupResult> | undefined;
    const start = () => (opened ??= boot());
    const render = () => renderApp({ path: PATH, from: '/plan/loans', historyKey: 'k1', start });
    const first = render();
    await screen.findByText(sentence(UNDATED));
    first.unmount();

    const { router } = render();
    expect(await screen.findByText(sentence(UNDATED))).toBeVisible();
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/plan/loans');
    await waitFor(() => {
      expect(screen.queryByText(ANY_UNDATED)).toBeNull();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
