import { describe, expect, it } from 'vitest';
import { all, facts, lend, live, single, taxed, TAX_REFUSED, together } from './loan-tax-fixtures';
import type { MinorUnits } from '../..';
import { standardEntry } from '../../__tests__/standard-entry-fixtures';
import { chequing } from './fixtures';

describe('a row that would come back before a start with tax (#700, L583)', () => {
  const row = lend('more', '2027-03-01', 20000, 2);
  /** The live start, moved: it is still the row of 1,150.00. */
  const moved = (date: string, hasTax: boolean) =>
    facts({ ...live(date, 1, hasTax), amount: 115000 as MinorUnits });
  const stored = moved('2027-03-05', true);

  it('stays in Recently Deleted on Restore all, and an unrelated row comes back', () => {
    expect(all([row], stored)).toEqual({ restore: [], kept: [['more', TAX_REFUSED]] });
    const other = standardEntry({ id: 'other' as never, accountId: chequing.id });
    expect(all([row, other], stored)).toEqual({
      restore: ['other'],
      kept: [['more', TAX_REFUSED]],
    });
  });

  it.each([
    ['the start has no tax', moved('2027-03-05', false)],
    ['the start is moved before March 1', moved('2027-02-20', true)],
  ])('comes back when %s', (_, loan) => {
    expect(all([row], loan)).toEqual({ restore: ['more'], kept: [] });
  });

  it('is refused by the single Restore as before', () => {
    expect(single(row, stored)).toMatchObject({ kind: 'loan-refused' });
  });

  it('is refused together on Restore, and never on Undo', () => {
    expect(together(row, stored, 'restore')).toEqual({ more: 'tax-not-counted' });
    expect(together(row, stored, 'undo')).toEqual({});
  });
});

describe('the deleted start comes back on the day of a start with tax (#700, L606)', () => {
  const start = lend('start', '2027-01-10', 115000, 1, taxed(15000));
  const stored = facts(live('2027-01-10', 2, true));

  it('is refused by Restore and by Restore all', () => {
    expect(single(start, stored)).toEqual(TAX_REFUSED);
    expect(all([start], stored)).toEqual({ restore: [], kept: [['start', TAX_REFUSED]] });
  });

  it('comes back once the tax is removed from the live start', () => {
    const untaxed = facts(live('2027-01-10', 2, false));
    expect(single(start, untaxed)).toEqual({ kind: 'ok' });
    expect(all([start], untaxed)).toEqual({ restore: ['start'], kept: [] });
  });

  it.each(['2027-01-15', '2027-01-05'])(
    'is still refused when the live start is only moved to %s',
    (date) => {
      expect(single(start, facts(live(date, 2, true)))).toMatchObject({ kind: 'loan-refused' });
    },
  );

  it.each([
    ['a', TAX_REFUSED],
    ['c', { kind: 'ok' }],
  ])('lets the id decide the start when date and time are equal: %s beside b', (id, expected) => {
    const row = lend(id, '2027-01-10', 115000, 2);
    expect(single(row, facts(live('2027-01-10', 2, true, 'b')))).toEqual(expected);
  });

  it('brings back one of two same-day rows on Restore all, and keeps the one that would stop a tax', () => {
    const untaxed = facts(live('2027-01-10', 3, false));
    const a = lend('a', '2027-01-10', 100, 1);
    const b = lend('b', '2027-01-10', 100, 2, taxed(10));
    expect(all([a, b], untaxed)).toEqual({ restore: ['a'], kept: [['b', TAX_REFUSED]] });
    expect(all([b, a], untaxed)).toEqual({ restore: ['b'], kept: [['a', TAX_REFUSED]] });
  });

  it('is refused together on Restore, and never on Undo', () => {
    expect(together(start, stored, 'restore')).toEqual({ start: 'tax-not-counted' });
    expect(together(start, stored, 'undo')).toEqual({});
  });
});

describe('a taxed row comes back after an earlier start (#700, L650)', () => {
  const row = lend('start', '2027-01-10', 115000, 1, taxed(15000));
  const stored = facts(live('2027-01-05', 2, false));

  it('is refused by Restore and by Restore all', () => {
    expect(single(row, stored)).toEqual(TAX_REFUSED);
    expect(all([row], stored)).toEqual({ restore: [], kept: [['start', TAX_REFUSED]] });
  });

  it('comes back once the live start is moved after January 10', () => {
    const moved = facts(live('2027-01-15', 2, false));
    expect(single(row, moved)).toEqual({ kind: 'ok' });
    expect(all([row], moved)).toEqual({ restore: ['start'], kept: [] });
  });

  it('is refused together on Restore, and never on Undo', () => {
    expect(together(row, stored, 'restore')).toEqual({ start: 'tax-not-counted' });
    expect(together(row, stored, 'undo')).toEqual({});
  });

  it.each([
    ['a tax rate', { taxRate: taxed(1).taxRate }],
    ['a tax amount', { taxAmount: taxed(15000).taxAmount }],
  ])('counts %s alone as tax', (_, tax) => {
    expect(single(lend('start', '2027-01-10', 115000, 1, tax), stored)).toEqual(TAX_REFUSED);
  });
});
