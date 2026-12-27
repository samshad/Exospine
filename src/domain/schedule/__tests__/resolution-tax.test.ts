import { describe, expect, it } from 'vitest';
import {
  minorUnits,
  NO_TAX_FIELDS,
  planResolution,
  type Entry,
  type MinorUnits,
  type ResolutionContext,
  type TaxRate,
} from '../..';
import { day, id, NOW, waiting } from './schedule-fixtures';

const money = (value: number): MinorUnits => {
  const parsed = minorUnits(value);
  if (!parsed.ok) throw new Error('fixture');
  return parsed.value;
};

/** A monthly bill of 113.00 with 13% HST inside: 13.00. */
function bill(over: Partial<Entry> = {}): Entry {
  return waiting({
    amount: money(11_300),
    taxRateId: 'hst',
    taxLabel: 'HST',
    taxRate: 13_000 as TaxRate,
    taxAmount: money(1_300),
    taxIsManual: false,
    ...over,
  });
}

const context = (over: Partial<ResolutionContext> = {}): ResolutionContext => ({
  action: 'pay',
  paidOn: day('2027-02-05'),
  amount: null,
  fromNowOn: false,
  nextIds: [id('n1')],
  nextGroup: null,
  now: NOW,
  ...over,
});

const pay = (row: Entry, amount: number, over: Partial<ResolutionContext> = {}) =>
  planResolution([row], context({ amount: money(amount), ...over }));

const RATE = { taxRateId: 'hst', taxLabel: 'HST', taxRate: 13_000, taxIsManual: false };

describe('the tax of a row paid with another amount', () => {
  it('recomputes the rate tax and keeps the planned one for the next', () => {
    const plan = pay(bill(), 22_600);
    expect(plan.rows[0]).toMatchObject({ ...RATE, amount: 22_600, taxAmount: 2_600 });
    expect(plan.next[0]).toMatchObject({ ...RATE, amount: 11_300, taxAmount: 1_300 });
  });

  it('gives the next one the new amount and tax from now on', () => {
    const plan = pay(bill(), 22_600, { fromNowOn: true });
    expect(plan.rows[0]).toMatchObject({ ...RATE, amount: 22_600, taxAmount: 2_600 });
    expect(plan.next[0]).toMatchObject({ ...RATE, amount: 22_600, taxAmount: 2_600 });
  });

  it('takes the next one from the saved row when it is given', () => {
    const plan = pay(bill(), 22_600, { planned: [bill()] });
    expect(plan.next[0]).toMatchObject({ amount: 11_300, taxAmount: 1_300 });
    expect(plan.before).toEqual([bill()]);
  });

  it('never leaves a tax above the new amount', () => {
    expect(pay(bill(), 500).rows[0]).toMatchObject({ amount: 500, taxAmount: 58 });
  });

  it('leaves a row with no tax without one', () => {
    const plan = pay(bill(NO_TAX_FIELDS), 22_600);
    expect(plan.rows[0]).toMatchObject({ ...NO_TAX_FIELDS, amount: 22_600 });
  });

  it.each([
    ['with a rate', {}],
    ['without a rate', { taxRateId: null, taxLabel: null, taxRate: null }],
  ])('keeps a typed tax %s while it fits the new amount', (_name, over) => {
    const row = bill({ ...over, taxAmount: money(900), taxIsManual: true });
    for (const amount of [22_600, 900]) {
      expect(pay(row, amount).rows[0]).toMatchObject({
        taxRate: row.taxRate,
        taxAmount: 900,
        taxIsManual: true,
      });
    }
  });

  it('takes the rate again when a typed tax no longer fits', () => {
    const plan = pay(bill({ taxAmount: money(900), taxIsManual: true }), 500);
    expect(plan.rows[0]).toMatchObject({ ...RATE, amount: 500, taxAmount: 58 });
  });

  it('drops a typed tax without a rate that no longer fits', () => {
    const row = bill({
      taxRateId: null,
      taxLabel: null,
      taxRate: null,
      taxAmount: money(900),
      taxIsManual: true,
    });
    expect(pay(row, 500).rows[0]).toMatchObject({ ...NO_TAX_FIELDS, amount: 500 });
  });

  it('takes the tax as given when the amount is the row’s own', () => {
    const row = bill({ taxAmount: money(700) });
    expect(pay(row, 11_300).rows[0]).toMatchObject({ amount: 11_300, taxAmount: 700 });
  });

  it('changes neither amount nor tax on Skip', () => {
    const plan = pay(bill(), 22_600, { action: 'skip' });
    expect(plan.rows[0]).toMatchObject({ amount: 11_300, taxAmount: 1_300 });
    expect(plan.next[0]).toMatchObject({ amount: 11_300, taxAmount: 1_300 });
  });
});
