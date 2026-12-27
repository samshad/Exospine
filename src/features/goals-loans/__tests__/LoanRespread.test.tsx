import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RespreadHost, Settled } from './loan-action-hosts';
import { renderLoanAction } from './render-loan-action';
import type { CivilDate, MinorUnits } from '@/domain';
import { LOAN, loanSeed, paymentRow, waitingRow } from './loan-action-seed';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const date = (value: string) => value as CivilDate;
const PLAN = {
  planKind: 'installments',
  installmentCount: 4,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: date('2026-12-20'),
} as const;
// 1000.00 started, 400.00 paid: 600.00 left over two uneven waiting Installments.
const ROWS = [
  paymentRow('p1', 40000),
  waitingRow('w1', '2026-12-20', 40000),
  waitingRow('w2', '2027-01-20', 20000),
];

async function open(loan: Parameters<typeof loanSeed>[0] = PLAN, always = false) {
  const app = await renderLoanAction(
    <>
      <Settled loanId={LOAN} />
      <RespreadHost loanId={LOAN} always={always} />
    </>,
    loanSeed(loan, ROWS),
  );
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const waiting = () =>
    app.query<{ amount: number; due_on: string }>(
      "SELECT amount, due_on FROM entries WHERE status = 'scheduled' ORDER BY due_on",
    );
  return { user, waiting };
}

describe('Respread', () => {
  it('rebuilds the waiting Installments evenly over what is left, from the soonest due date', async () => {
    const { user, waiting } = await open();
    await user.click(await screen.findByRole('button', { name: 'Respread' }));
    expect(await screen.findByText('Installments respread')).toBeVisible();
    await waitFor(async () => {
      expect((await waiting()).map((row) => row.amount)).toEqual([30000, 30000]);
    });
    expect((await waiting()).map((row) => row.due_on)).toEqual(['2026-12-20', '2027-01-20']);
  });

  it('puts the old Installments back with Undo', async () => {
    const { user, waiting } = await open();
    await user.click(await screen.findByRole('button', { name: 'Respread' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect((await waiting()).map((row) => row.amount)).toEqual([40000, 20000]);
    });
  });

  it.each([
    ['a Flexible', {}],
    ['an archived', { ...PLAN, isArchived: true }],
    ['a settled', { ...PLAN, principal: 40000 as MinorUnits }],
  ])('is not offered on %s Loan', async (_name, loan) => {
    await open(loan);
    expect(await screen.findByText(/^Loan (open|settled)$/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Respread' })).toBeNull();
  });

  it('says nothing was changed when the write refuses (no Installments plan)', async () => {
    const { user, waiting } = await open({}, true);
    await user.click(await screen.findByRole('button', { name: 'Respread' }));
    expect(await screen.findByText("Couldn't record it. Nothing was changed.")).toBeVisible();
    expect((await waiting()).map((row) => row.amount)).toEqual([40000, 20000]);
  });
});
