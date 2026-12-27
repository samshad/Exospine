import { describe, expect, it } from 'vitest';

import { MAX_MINOR_UNITS, trimmedInstallments, type Entry } from '../..';
import { CAD, FOUR, paid, planLoan, planOf, principal } from './loan-fault-fixtures';
import { changesOf, day, entryId, loan, m } from './loan-fixtures';

const flexible = loan();
const more = principal({ id: entryId('more'), amount: m(50000) });

/** The changes of a write that takes the rows with these ids away. */
const without = (rows: readonly Entry[], ids: readonly string[], of = flexible) =>
  changesOf(
    trimmedInstallments(
      of,
      rows,
      rows.filter((row) => !ids.includes(row.id)),
    ),
  );

/** 1,000.00 and 500.00 lent, 4 Installments of 375.00 wait. */
const LENT = [principal(), more, ...planOf(1, FOUR, { amount: m(37500) })];

describe('trimmedInstallments', () => {
  it('takes what a write added from the last Installments', () => {
    expect(without(LENT, ['more'])).toEqual(['w-1-2027-04-10:x', 'w-1-2027-03-10:25000']);
  });

  it('changes nothing when no more waits than is left', () => {
    const rows = [principal(), more, ...planOf(1, FOUR)];
    expect(without(rows, ['more'])).toEqual([]);
  });

  it('trims only what goes past what is left', () => {
    const rows = [principal(), more, ...planOf(1, FOUR, { amount: m(30000) })];
    expect(without(rows, ['more'])).toEqual(['w-1-2027-04-10:10000']);
  });

  it('counts Installments that the same write takes away', () => {
    expect(without(LENT, ['more', 'w-1-2027-02-10'])).toEqual(['w-1-2027-04-10:25000']);
  });

  it('removes every Installment when the payments cover what is left', () => {
    const rows = [
      principal(),
      more,
      paid('p', { amount: m(120000) }),
      ...planOf(1, ['01-10', '02-10', '03-10'], { amount: m(10000) }),
    ];
    expect(without(rows, ['more'])).toEqual([
      'w-1-2027-03-10:x',
      'w-1-2027-02-10:x',
      'w-1-2027-01-10:x',
    ]);
  });

  it('takes only the growth from a Loan with two plans', () => {
    const twice = planLoan();
    const rows = [
      principal(),
      more,
      ...planOf(1, FOUR, { amount: m(37500) }),
      ...planOf(2, FOUR, { amount: m(37500) }),
    ];
    expect(without(rows, ['more'], twice)).toEqual(['w-2-2027-04-10:x', 'w-1-2027-04-10:25000']);
    expect(without(rows, [], twice)).toEqual([]);
  });

  it('changes nothing when less is too much than before', () => {
    const rows = [principal(), ...planOf(1, FOUR), ...planOf(2, FOUR)];
    expect(without(rows, ['w-2-2027-04-10'])).toEqual([]);
  });

  it('trims a Flexible Loan with one scheduled payment', () => {
    const rows = [principal(), more, ...planOf(1, ['01-10'], { amount: m(150000) })];
    expect(without(rows, ['more'])).toEqual(['w-1-2027-01-10:100000']);
  });

  it('goes by the Due date, and by the date of the row when it has none', () => {
    const half = { amount: m(75000) };
    const rows = [
      principal(),
      more,
      ...planOf(1, ['01-10'], { ...half, dueOn: null, occurredOn: day('2027-05-10') }),
      ...planOf(1, ['02-10'], half),
    ];
    expect(without(rows, ['more'])).toEqual(['w-1-2027-01-10:25000']);
  });

  it('changes nothing when nothing waits', () => {
    expect(without([principal(), more], ['more'])).toEqual([]);
  });

  it('changes nothing when a total is too large to count, before or after', () => {
    const huge = m(MAX_MINOR_UNITS);
    const waiting = planOf(1, FOUR, { amount: huge });
    expect(without([principal(), more, ...waiting], ['more'])).toEqual([]);
    const lent = [principal({ amount: huge }), more, ...planOf(1, FOUR)];
    expect(without(lent, ['principal'])).toEqual([]);
  });

  it('leaves the Installments of another Loan and of another currency alone', () => {
    const rows = [
      principal(),
      more,
      ...planOf(1, FOUR, { loanId: 'l2', amount: m(90000) }),
      ...planOf(2, FOUR, { currency: CAD, amount: m(90000) }),
    ];
    expect(without(rows, ['more'])).toEqual([]);
  });
});
