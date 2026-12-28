/** #707 E: the notice of a mixed Loan whose amount is locked. */
import { describe, expect, it } from 'vitest';

import { loanFaultNotice } from '../model/loan-fault-text';
import { STATES, stored, WORDS } from './loan-fault-states';

/** Telling people to change the Loan's amount. */
const ADVICE = /change (only )?(its|the) amount/i;
const ADVISING = STATES.filter(([, , lines]) => lines.some((line) => ADVICE.test(line))).map(
  ([name, { loan, rows }, lines]) => ({ name, loan, rows, lines: [...lines] }),
);

it('covers the six b10 states', () => {
  expect(ADVISING).toHaveLength(6);
});

describe.each(ADVISING)('$name', ({ loan, rows, lines }) => {
  async function noticeOf(amountLocked?: boolean) {
    const read = await stored(loan, rows);
    if (read.fault === null) throw new Error('no fault');
    const state = amountLocked === undefined ? read.state : { ...read.state, amountLocked };
    return loanFaultNotice(read.fault, state, WORDS);
  }

  it('does not say to change a locked amount', async () => {
    const notice = await noticeOf(true);
    expect(notice.lines[0]).toBe(lines[0]);
    expect(notice.lines.join(' ')).toMatch(/Don't delete (it|them)/);
    expect(notice.lines.filter((line) => ADVICE.test(line))).toEqual([]);
  });

  it.each([false, undefined])('keeps its text with amountLocked %s', async (amountLocked) => {
    expect((await noticeOf(amountLocked)).lines).toEqual(lines);
  });
});

/** Telling people to change the Loan's side or currency. */
const ROW_ADVICE = /change (it back|the loan) in Edit loan/i;
const ROW_ADVISING = STATES.filter(([, , lines]) =>
  lines.some((line) => ROW_ADVICE.test(line)),
).map(([name, { loan, rows }, lines]) => ({ name, loan, rows, lines: [...lines] }));

it('covers the nine states that say to change side or currency', () => {
  expect(ROW_ADVISING).toHaveLength(9);
});

describe.each(ROW_ADVISING)('$name, side and currency', ({ loan, rows, lines }) => {
  async function noticeOf(rowLocked?: boolean) {
    const read = await stored(loan, rows);
    if (read.fault === null) throw new Error('no fault');
    const state = rowLocked === undefined ? read.state : { ...read.state, rowLocked };
    return loanFaultNotice(read.fault, state, WORDS);
  }

  it('does not say to change them while locked', async () => {
    const notice = await noticeOf(true);
    expect(notice.lines[0]).toBe(lines[0]);
    expect(notice.lines.filter((line) => ROW_ADVICE.test(line))).toEqual([]);
  });

  it.each([false, undefined])('keeps its text with rowLocked %s', async (rowLocked) => {
    expect((await noticeOf(rowLocked)).lines).toEqual(lines);
  });
});
