/** #700: what a person reads about a Loan whose start row is gone. */
import { describe, expect, it } from 'vitest';

import { loanFaultNotice, type LoanFaultState } from '../model/loan-fault-text';
import { loanNotSavedText } from '../model/loan-save-text';
import { STATES, stored, WORDS } from './loan-fault-states';

describe('why a Loan edit was not saved while the start row is gone', () => {
  it('names the later entry, the loan amount and the start date', () => {
    expect(loanNotSavedText('Car loan', { reason: 'start-row-gone' })).toBe(
      "Couldn't save Car loan. An entry added later now comes first on this loan, so the loan amount and the start date can't be changed.",
    );
  });
});

const ONE =
  "This payment is more than this loan can take. Don't delete it: you couldn't put it back. Check the amount of the payment. An entry added later now comes first on this loan, so the loan amount can't be changed.";
const TWO =
  "These payments are more than this loan can take. Don't delete them: you couldn't put them back. Check the amounts of the payments. An entry added later now comes first on this loan, so the loan amount can't be changed.";

/** Telling people to change the Loan's amount. */
const ADVICE = /change (only )?(its|the) amount/i;
const ALL = STATES.map(([name, { loan, rows }, lines]) => ({
  name,
  loan,
  rows,
  lines: [...lines] as string[],
}));
const TOO_MUCH = ALL.filter(({ lines }) => lines.some((line) => ADVICE.test(line)));

type Locks = Pick<LoanFaultState, 'startGone' | 'amountLocked' | 'rowLocked'>;

async function noticeOf({ loan, rows }: (typeof ALL)[number], locks: Locks) {
  const read = await stored(loan, rows);
  if (read.fault === null) throw new Error('no fault');
  return loanFaultNotice(read.fault, { ...read.state, ...locks }, WORDS);
}

describe.each(TOO_MUCH)('the page notice, $name', (state) => {
  const expected = [state.lines[0], state.name === 'b10, two payments' ? TWO : ONE];

  it('says that the amount can not be changed once the start row is gone', async () => {
    expect((await noticeOf(state, { startGone: true })).lines).toEqual(expected);
  });

  // The page passes both locks: a gone start locks the amount too.
  it('gives the gone start as the reason over a closed Account', async () => {
    const locks = { startGone: true, amountLocked: true, rowLocked: true };
    expect((await noticeOf(state, locks)).lines).toEqual(expected);
  });

  it('stays as before with the start row there', async () => {
    expect((await noticeOf(state, { startGone: false })).lines).toEqual(state.lines);
    expect((await noticeOf(state, {})).lines).toEqual(state.lines);
  });

  it('keeps the closed-Account line with the start row there', async () => {
    const closed = await noticeOf(state, { amountLocked: true });
    expect(await noticeOf(state, { amountLocked: true, startGone: false })).toEqual(closed);
    expect(closed.lines.join(' ')).not.toContain('An entry added later now comes first');
    // The same advice as with a closed Account; only the reason after it differs.
    expect(closed.lines[1]).toContain(expected[1]?.split(' An entry added')[0]);
  });
});

describe.each(ALL)('the page notice with a gone start, $name', (state) => {
  it('never says to change the amount', async () => {
    const { lines } = await noticeOf(state, { startGone: true, amountLocked: true });
    expect(lines.filter((line) => ADVICE.test(line))).toEqual([]);
  });
});
