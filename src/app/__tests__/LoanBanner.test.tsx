import { entrySeed, loanStatement, testLoan } from '@/db/testing';
import type { LoanId } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loanRow } from './helpers/loan-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const lid = 'l1' as LoanId;
const INSTALLMENTS = { planKind: 'installments', installmentCount: 4, intervalCount: 1 } as const;
const principal = loanRow('p1', lid, 'loan-principal', 100000);
const waiting = loanRow('w1', lid, 'loan-payment', 25000, {
  status: 'scheduled',
  occurredOn: '2027-01-01' as never,
});

function open(loan: Parameters<typeof testLoan>[0], rows: Parameters<typeof entrySeed>[0]) {
  return renderApp({
    path: `/plan/loans/${lid}`,
    seed: [...ONBOARDED, loanStatement(testLoan({ id: lid, ...loan })), ...entrySeed(rows)],
  });
}

describe('Loan ran-out banner (story 79)', () => {
  it('shows "<amount> left, nothing scheduled" on an Installments Loan with money left and nothing waiting', async () => {
    open(INSTALLMENTS, [principal]);
    expect(await screen.findByText(/nothing scheduled/)).toHaveTextContent(
      '$1,000.00 CAD left, nothing scheduled',
    );
  });

  it('is hidden while an Installment is waiting', async () => {
    open(INSTALLMENTS, [principal, waiting]);
    await settled();
    expect(screen.queryByText(/nothing scheduled/)).not.toBeInTheDocument();
  });

  it('is hidden on a Flexible Loan', async () => {
    open({}, [principal]);
    await settled();
    expect(screen.queryByText(/nothing scheduled/)).not.toBeInTheDocument();
  });

  it('is hidden once the Loan is settled', async () => {
    open(INSTALLMENTS, [principal, loanRow('pay', lid, 'loan-payment', 100000)]);
    await settled();
    expect(screen.queryByText(/nothing scheduled/)).not.toBeInTheDocument();
  });
});

/** The page is loaded (heading, Entries listed) and the waiting Installments had time to be read. */
async function settled() {
  await screen.findByRole('heading', { name: 'Loan to Sam' });
  await screen.findByText(/\d entr(y|ies)$/);
  await new Promise((resolve) => setTimeout(resolve, 100));
}
