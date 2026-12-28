import { describe, expect, it } from 'vitest';
import { buildDeleteBundle, checkRestore, type Loan, loanRefusedText, stopsLoanTax } from '../..';
import { NOW, chequing, ctx } from './fixtures';
import { all, day, facts, lend, live, LOAN, single, taxed } from './loan-tax-fixtures';

describe('Restores that lose no tax go through as before (#700)', () => {
  it('brings the deleted start with tax back before a later row without tax', () => {
    const start = lend('start', '2027-01-10', 115000, 1, taxed(15000));
    const loan = facts(live('2027-03-01', 2, false));
    expect(single(start, loan)).toEqual({ kind: 'ok' });
    expect(all([start], loan)).toEqual({ restore: ['start'], kept: [] });
  });

  it.each([
    ['on the same day', '2027-01-10'],
    ['later', '2027-03-01'],
  ])('brings an untaxed row back %s when no row has tax', (_, date) => {
    const row = lend('more', date, 20000, 2);
    expect(single(row, facts(live('2027-01-10', 1, false)))).toEqual({ kind: 'ok' });
  });

  it('brings an earlier untaxed row back on Restore all when no row has tax', () => {
    const row = lend('more', '2027-03-01', 20000, 2);
    expect(all([row], facts(live('2027-03-05', 1, false)))).toEqual({
      restore: ['more'],
      kept: [],
    });
  });

  it.each([
    ['payment', 'posted' as const],
    ['waiting Installment', 'scheduled' as const],
  ])('leaves a %s alone on a Loan whose start has tax', (_, status) => {
    const row = lend('pay', '2027-02-05', 1000, 2, {
      kind: 'loan-payment',
      direction: 'outflow',
      status,
    });
    const loan = facts(live('2027-01-10', 1, true));
    expect(single(row, loan)).toEqual({ kind: 'ok' });
    expect(all([row], loan)).toEqual({ restore: ['pay'], kept: [] });
  });

  it('brings a whole deleted Loan back with a taxed row that is not its start', () => {
    const loan = { id: LOAN, name: 'Loan', currency: 'USD', principal: 100000 } as Loan;
    const entries = [
      lend('start', '2027-01-10', 100000, 1),
      lend('more', '2027-03-01', 20000, 2, taxed(2000)),
    ];
    const [item] = buildDeleteBundle([{ type: 'loan', loan, entries }], NOW, 'g1').items;
    if (item === undefined) throw new Error('fixture');
    expect(checkRestore(item, ctx({ accounts: [chequing] }))).toEqual({ kind: 'ok' });
  });
});

describe('stopsLoanTax', () => {
  const taxedStart = facts(live('2027-03-05', 1, true));
  const row = lend('more', '2027-03-01', 20000, 2);

  it('stops a Posted lend row that would come before a start with tax', () => {
    expect(stopsLoanTax(row, taxedStart)).toBe(true);
  });

  it('stops nothing when the Loan has no start row', () => {
    expect(stopsLoanTax({ ...row, ...taxed(2000) }, facts(null))).toBe(false);
  });

  it.each([
    ['is not Posted', { status: 'scheduled' as const }],
    ['is not a lend row', { kind: 'loan-payment' as const, occurredOn: day('2027-03-01') }],
  ])('stops nothing for a row that %s', (_, over) => {
    expect(stopsLoanTax({ ...row, ...over }, taxedStart)).toBe(false);
  });
});

describe('the words of the refusal', () => {
  it('says what to change in the loan first', () => {
    expect(loanRefusedText('tax-not-counted')).toBe(
      'If this entry came back, the tax on this loan would no longer count. Remove the tax or change the start date in the loan first, then restore this entry.',
    );
  });
});
