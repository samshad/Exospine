import { loanActionsOffered } from '@/domain';
import { STORED } from '@/domain/loans/__tests__/loan-fault-fixtures';
import { moneyText } from '@/test/money-text';
import { describe, expect, it } from 'vitest';

import { loanLocks } from '../model/loan-editor';
import { loanFaultNotice } from '../model/loan-fault-text';
import { STATES, stored, WORDS } from './loan-fault-states';

describe('the notice of a mixed Loan', () => {
  it.each(STATES)('%s', async (_name, { loan, rows }, lines) => {
    const { state, fault } = await stored(loan, rows);
    if (fault === null) throw new Error('no fault');
    const notice = loanFaultNotice(fault, state, WORDS);
    expect(notice).toEqual({ lines, edit: false });

    // Every step named is open: now for the first way, and once the payments are deleted.
    const wrong = new Set(fault.kind === 'mixed' ? fault.payments.map((row) => row.id) : []);
    const after = (
      await stored(
        loan,
        rows.filter((row) => !wrong.has(row.id)),
      )
    ).state;
    const locks = loanLocks(after.loan, after.paymentsMade > 0, after.otherRows > 0);
    const text = notice.lines.join(' ');
    if (/change it back|change the loan/.test(text)) expect(locks.start).toBe(false);
    const offered = loanActionsOffered(after.loan, after.settled);
    if (text.includes('Respread')) expect(offered.respread).toBe(true);
    if (/record (it|the payments?|them) again/.test(text)) expect(offered.pay).toBe(true);
  });
});

it('says of a doubled Loan what waits, what is left and how to mend it', async () => {
  const { loan, rows } = STORED.doubledRespread;
  const { state, fault } = await stored(loan, rows);
  if (fault === null) throw new Error('no fault');
  expect(loanFaultNotice(fault, state, WORDS)).toEqual({
    lines: [
      `This loan has too many Installments. ${moneyText('$2,000.00 CAD')} is waiting, but only ${moneyText('$1,000.00 CAD')} is left.`,
      'To fix it, open Edit loan, change the number of payments and save. Then look at the dates. Change the number again if you need to.',
    ],
    edit: true,
  });
});
