import { entrySeed, loanStatement, testLoan } from '@/db/testing';
import type { CurrencyCode, LoanId } from '@/domain';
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
