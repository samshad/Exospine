import { entrySeed, loanStatement, testLoan } from '@/db/testing';
import { type CurrencyCode, DEFAULT_ACCOUNT_ID, type LoanId } from '@/domain';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { loanRow } from './helpers/loan-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';

const lid = (id: string) => id as LoanId;
const CAR = testLoan({ id: lid('l-car'), name: 'Car loan', direction: 'borrowed' });
const SAM = testLoan({ id: lid('l-sam'), name: 'Loan to Sam', direction: 'lent' });
const open = (loans: ReturnType<typeof testLoan>[], rows: ReturnType<typeof entrySeed>) =>
  renderApp({ path: '/plan/loans', seed: [...ONBOARDED, ...loans.map(loanStatement), ...rows] });

describe('Loans totals card (stories 55, 56)', () => {
  it('shows "You owe" and "You\'re owed" for each currency', async () => {
    const usd = testLoan({
      id: lid('l-usd'),
      name: 'Dollar loan',
      direction: 'lent',
      currency: 'USD' as CurrencyCode,
    });
    open(
      [CAR, SAM, usd],
      entrySeed([
        loanRow('p1', CAR.id, 'loan-principal', 500000),
        loanRow('p2', SAM.id, 'loan-principal', 100000),
        loanRow('p3', usd.id, 'loan-principal', 30000, { currency: 'USD' as CurrencyCode }),
      ]),
    );
    expect(
      await screen.findByText(
        (_, node) =>
          node?.tagName === 'P' &&
          node.textContent === "You owe $5,000.00 CAD · You're owed $1,000.00 CAD",
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        (_, node) =>
          node?.tagName === 'P' &&
          node.textContent === "You owe $0.00 USD · You're owed $300.00 USD",
      ),
    ).toBeVisible();
  });

  it('counts an archived Loan that is not settled', async () => {
    open(
      [{ ...CAR, isArchived: true }],
      entrySeed([loanRow('p1', CAR.id, 'loan-principal', 500000)]),
    );
    expect(
      await screen.findByText(
        (_, node) =>
          node?.tagName === 'P' &&
          node.textContent === "You owe $5,000.00 CAD · You're owed $0.00 CAD",
      ),
    ).toBeVisible();
  });

  it('shows "Nothing owed either way" with no Loans or only settled ones', async () => {
    open(
      [SAM],
      entrySeed([
        loanRow('p1', SAM.id, 'loan-principal', 100000),
        loanRow('p2', SAM.id, 'loan-payment', 100000),
      ]),
    );
    expect(await screen.findByText('Nothing owed either way')).toBeVisible();
  });
});

describe('Loans totals with interest (#813)', () => {
  it('says "You owe $9,166.67" while 11 Installments of 880.00 wait', async () => {
    const car = testLoan({
      ...CAR,
      principal: 1000000 as never,
      startMode: 'account',
      accountId: DEFAULT_ACCOUNT_ID,
      interestCategoryId: 'cat-other-expense' as never,
    });
    const waiting = Array.from({ length: 11 }, (_, i) =>
      loanRow(`w${String(i).padStart(2, '0')}`, car.id, 'loan-payment', 88000, {
        status: 'scheduled',
        scheduleKind: 'upcoming',
        occurredOn: '2027-01-12' as never,
        loanInterestAmount: 4663 as never,
        categoryId: 'cat-other-expense' as never,
      }),
    );
    open(
      [car],
      entrySeed([
        loanRow('p1', car.id, 'loan-principal', 1000000),
        loanRow('pay1', car.id, 'loan-payment', 88000, {
          loanInterestAmount: 4667 as never,
          categoryId: 'cat-other-expense' as never,
        }),
        ...waiting,
      ]),
    );
    expect(
      await screen.findByText(
        (_, node) =>
          node?.tagName === 'P' &&
          node.textContent === "You owe $9,166.67 CAD · You're owed $0.00 CAD",
      ),
    ).toBeVisible();
  });
});
