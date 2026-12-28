import { entrySeed, loanStatement, testLoan } from '@/db/testing';
import type { CategoryId, CivilDate, LoanId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loanRow } from './helpers/loan-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const lid = 'l1' as LoanId;
const INSTALLMENTS = {
  planKind: 'installments',
  installmentCount: 4,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: '2027-01-01' as CivilDate,
} as const;
const principal = loanRow('p1', lid, 'loan-principal', 100000);
const waiting = (id: string, cents: number, on: string) =>
  loanRow(id, lid, 'loan-payment', cents, { status: 'scheduled', occurredOn: on as CivilDate });

function open(
  loan: Parameters<typeof testLoan>[0] = {},
  extra: Parameters<typeof entrySeed>[0] = [],
) {
  const user = userEvent.setup();
  renderApp({
    path: `/plan/loans/${lid}`,
    seed: [
      ...ONBOARDED,
      loanStatement(
        testLoan({
          id: lid,
          name: 'Loan to Sam',
          countedCategoryId: 'cat-transport' as CategoryId,
          ...loan,
        }),
      ),
      ...entrySeed([principal, ...extra]),
    ],
  });
  return user;
}

const button = (name: string) => screen.findByRole('button', { name });
const FORGIVE = 'Forgive remaining';
const balanceLeft = () => screen.findByRole('button', { name: /Balance Left/ });

/** The page is loaded and its Entries counted and read, so a missing button is really missing. */
async function loaded() {
  await screen.findByRole('heading', { name: 'Loan to Sam', level: 1 });
  await screen.findByText(/\d entr(y|ies)$/);
  await new Promise((resolve) => setTimeout(resolve, 100));
}

describe('Loan page Forgive remaining (stories 86, 87, 90)', () => {
  it('the header button opens the Forgive dialog; saving settles the Loan and Undo brings it back', async () => {
    const user = open();
    await user.click(await button(FORGIVE));
    const dialog = await screen.findByRole('dialog', { name: FORGIVE });
    await user.click(within(dialog).getByRole('button', { name: FORGIVE }));
    expect(await screen.findByText(/^Forgave .*1,000\.00/)).toBeVisible();
    expect(await screen.findByText('2 entries')).toBeVisible();
    expect(await balanceLeft()).toHaveTextContent('$0.00 CAD');
    expect(screen.queryByRole('button', { name: FORGIVE })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('1 entry')).toBeVisible();
    expect(await balanceLeft()).toHaveTextContent('$1,000.00 CAD');
    expect(await button(FORGIVE)).toBeVisible();
  });

  it('Cancel closes the dialog and writes nothing', async () => {
    const user = open();
    await user.click(await button(FORGIVE));
    const dialog = await screen.findByRole('dialog', { name: FORGIVE });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: FORGIVE })).toBeNull();
    expect(screen.getByText('1 entry')).toBeVisible();
    expect(screen.queryByText(/^Forgave/)).toBeNull();
  });

  it('the ran-out banner has Forgive remaining beside Add payment', async () => {
    const user = open(INSTALLMENTS);
    const banner = (await screen.findByText(/nothing scheduled/)).closest<HTMLElement>(
      '[role="status"]',
    );
    if (banner === null) throw new Error('no banner');
    expect(within(banner).getByRole('button', { name: 'Add payment' })).toBeVisible();
    await user.click(within(banner).getByRole('button', { name: FORGIVE }));
    const dialog = await screen.findByRole('dialog', { name: FORGIVE });
    await user.click(within(dialog).getByRole('button', { name: FORGIVE }));
    expect(await screen.findByText(/^Forgave .*1,000\.00/)).toBeVisible();
    expect(await balanceLeft()).toHaveTextContent('$0.00 CAD');
  });

  it('is absent on a settled Loan', async () => {
    open({}, [loanRow('pay', lid, 'loan-payment', 100000)]);
    await loaded();
    expect(screen.queryByRole('button', { name: FORGIVE })).toBeNull();
  });

  it('is absent on an archived Loan', async () => {
    open({ isArchived: true });
    await loaded();
    expect(screen.queryByRole('button', { name: FORGIVE })).toBeNull();
  });
});

describe('Loan page Respread (story 90)', () => {
  const rows = [
    loanRow('pay', lid, 'loan-payment', 40000),
    waiting('w1', 40000, '2027-01-01'),
    waiting('w2', 20000, '2027-02-01'),
  ];

  it('rebuilds the waiting Installments evenly; Undo puts them back', async () => {
    const user = open(INSTALLMENTS, rows);
    await user.click(await button('Respread'));
    expect(await screen.findByText('Installments respread')).toBeVisible();
    expect(await screen.findAllByText(/300\.00/)).not.toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findAllByText(/400\.00/)).not.toHaveLength(0);
    await waitFor(() => {
      expect(screen.queryByText(/300\.00/)).toBeNull();
    });
  });

  it('is not offered on a Flexible Loan', async () => {
    open({}, [loanRow('pay', lid, 'loan-payment', 40000)]);
    await loaded();
    expect(screen.queryByRole('button', { name: 'Respread' })).toBeNull();
  });

  it('is not offered on a settled Installments Loan', async () => {
    open(INSTALLMENTS, [loanRow('pay', lid, 'loan-payment', 100000)]);
    await loaded();
    expect(screen.queryByRole('button', { name: 'Respread' })).toBeNull();
  });
});
