/** #707 E: the Loan page's notice about a Loan stored wrong, its amount locked. */
import { accountStatement, entrySeed, loanStatement, testAccount } from '@/db/testing';
import type { AccountId } from '@/domain';
import { CAD, paid, planLoan, principal } from '@/domain/loans/__tests__/loan-fault-fixtures';
import { m } from '@/domain/loans/__tests__/loan-fixtures';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const ACC = 'acc-1' as AccountId;
const OLD = 'acc-old' as AccountId;

/** A Borrowed Loan of 1,000.00 CAD into an Account, with 1,200.00 that came in: too much.
 * `closed` is the Closed Account, if any; with `OLD` the first Entry alone stands there. */
async function notice(closed: AccountId | null) {
  const startOn = closed === OLD ? OLD : ACC;
  const loan = planLoan({
    currency: CAD,
    direction: 'borrowed',
    startMode: 'account',
    accountId: ACC,
  });
  const seed = [
    ...ONBOARDED,
    accountStatement(testAccount({ id: ACC, isClosed: closed === ACC })),
    accountStatement(testAccount({ id: OLD, name: 'Old', isClosed: closed === OLD })),
    loanStatement(loan),
    ...entrySeed([
      principal({ currency: CAD, direction: 'inflow', accountId: startOn }),
      paid('wrong', { currency: CAD, amount: m(120000) }),
    ]),
  ];
  renderApp({ path: `/plan/loans/${loan.id}`, start: memoryStart(seed) });
  const found = await screen.findByRole('status', { name: /went the wrong way/ });
  await new Promise((resolve) => setTimeout(resolve, 100));
  return within(found)
    .getAllByRole('paragraph')
    .map((line) => line.textContent);
}

const ADVICE = /change (only )?(its|the) amount/i;

describe('the notice on the page of an Account Loan that is stored wrong', () => {
  it.each([
    ['the Loan’s Account is closed', ACC],
    ['only the first Entry’s Account is closed', OLD],
  ])('does not say to change the Loan amount when %s', async (_, closed) => {
    const lines = await notice(closed);
    expect(lines[0]).toContain('went the wrong way for this loan');
    expect(lines.join(' ')).toContain("Don't delete it");
    expect(lines.filter((line) => ADVICE.test(line))).toEqual([]);
  });

  it('on an open Account says it', async () => {
    const lines = await notice(null);
    expect(lines.join(' ')).toContain('change its amount in Edit loan');
  });
});
