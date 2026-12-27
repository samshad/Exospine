import { DEFAULT_MARKS, EMPTY_REPORT_FILTER, type NumberMarks, type ReportFilter } from '@/domain';
import { describe, expect, it } from 'vitest';

import { reportChips } from '../hooks/report-chips';
import { deletedLineText } from '../model/custom-report-texts';
import type { ReportChipNames } from '../model/report-types';

const NAMES: ReportChipNames = {
  accounts: new Map([['a1', 'Cash']]),
  categories: new Map([
    ['c1', 'Groceries'],
    ['c2', 'Housing'],
  ]),
  books: new Map([['b1', 'Shop']]),
};
const COMMA: NumberMarks = { decimal: ',', thousands: '.' };
const of = (over: Partial<ReportFilter>) => ({ ...EMPTY_REPORT_FILTER, ...over });
const labels = (f: ReportFilter, marks = DEFAULT_MARKS) =>
  reportChips(f, NAMES, marks).map((chip) => chip.label);

describe('reportChips', () => {
  it('starts with the period, which has no remove', () => {
    const [period] = reportChips(of({}), NAMES, DEFAULT_MARKS);
    expect(period?.key).toBe('period');
    expect(period?.group).toBe('timeline');
    expect(period?.remove).toBeNull();
  });

  it('reads several picks as "<first> +N" and an id with no name as deleted', () => {
    const chips = labels(
      of({
        books: ['home', 'b1', 'gone'] as never,
        accountIds: ['a1', 'zz'] as never,
        categoryIds: ['c1', 'c2'] as never,
      }),
    );
    expect(chips).toContain('Home +2');
    expect(chips).toContain('Cash +1');
    expect(chips).toContain('Categories: Groceries +1');
    expect(labels(of({ accountIds: ['zz'] as never }))).toContain('Deleted account');
    expect(labels(of({ books: ['gone'] as never }))).toContain('Deleted book');
    expect(labels(of({ categoryIds: ['zz'] as never }))).toContain('Categories: Deleted category');
  });

  it('says "Tax rate: <rate>%" for a Specific rate, in the person\'s marks', () => {
    const rate = (rateText: string, marks: NumberMarks) =>
      labels(of({ tax: { kind: 'rate', rateText } }), marks).slice(1);
    expect(rate('13', DEFAULT_MARKS)).toEqual(['Tax rate: 13%']);
    expect(rate('14.975', DEFAULT_MARKS)).toEqual(['Tax rate: 14.975%']);
    expect(rate('14,975', COMMA)).toEqual(['Tax rate: 14,975%']);
    expect(rate('13,0', COMMA)).toEqual(['Tax rate: 13%']);
    expect(rate('abc', DEFAULT_MARKS)).toEqual(['Tax rate not used: abc']);
  });

  it('gives a rate that does not read a chip under What whose × goes back to Any', () => {
    const f = of({ tax: { kind: 'rate', rateText: ' abc ' }, minAmount: '5' });
    const chip = reportChips(f, NAMES, DEFAULT_MARKS).find((c) => c.key === 'rate-unread');
    expect(chip?.label).toBe('Tax rate not used: abc');
    expect(chip?.group).toBe('what');
    expect(chip?.remove?.(f)).toEqual({ ...f, tax: { kind: 'any' } });
    expect(labels(of({ tax: { kind: 'rate', rateText: ' ' } }))).toEqual(labels(of({})));
  });

  it('gives one good and one bad bound a chip each, and each × clears only its own', () => {
    const f = of({ minAmount: '1.2.3', maxAmount: '200', search: 'milk' });
    const chips = reportChips(f, NAMES, DEFAULT_MARKS).slice(2);
    expect(chips.map((chip) => chip.label)).toEqual(['Under 200', 'Minimum not used: 1.2.3']);
    expect(chips.map((chip) => chip.group)).toEqual(['search-and-amount', 'search-and-amount']);
    expect(chips.map((chip) => chip.remove?.(f))).toEqual([
      { ...f, maxAmount: '' },
      { ...f, minAmount: '' },
    ]);
  });

  it('gives two bad bounds two chips, and a blank bound none', () => {
    const f = of({ minAmount: 'x', maxAmount: ' 1.2.3 ' });
    const chips = reportChips(f, NAMES, DEFAULT_MARKS).slice(1);
    expect(chips.map((chip) => chip.label)).toEqual([
      'Minimum not used: x',
      'Maximum not used: 1.2.3',
    ]);
    expect(chips[1]?.remove?.(f)).toEqual({ ...f, maxAmount: '' });
    expect(labels(of({ minAmount: ' ', maxAmount: '' }))).toEqual(labels(of({})));
  });

  it('clears both bounds from the amount chip that names both', () => {
    const f = of({ minAmount: '5', maxAmount: '200' });
    const chip = reportChips(f, NAMES, DEFAULT_MARKS).find((c) => c.key === 'amount');
    expect(chip?.remove?.(f)).toEqual({ ...f, minAmount: '', maxAmount: '' });
  });

  it('puts the chips in panel order', () => {
    const f = of({
      books: ['home'] as never,
      accountIds: ['a1'] as never,
      side: 'income',
      categoryIds: ['c1'] as never,
      noSubcategory: true,
      tax: { kind: 'with' },
      currencies: ['CAD'] as never,
      search: 'milk',
      minAmount: '5',
    });
    expect(reportChips(f, NAMES, DEFAULT_MARKS).map((chip) => chip.group)).toEqual([
      'timeline',
      'accounts-and-books',
      'accounts-and-books',
      'what',
      'what',
      'what',
      'what',
      'what',
      'search-and-amount',
      'search-and-amount',
    ]);
  });

  it('writes "Not: ..." for the Not these categories choice', () => {
    expect(labels(of({ categoryIds: ['c1'] as never, notTheseCategories: true }))).toContain(
      'Not: Groceries',
    );
  });

  it('writes amounts in the number marks the person uses and leaves an unreadable bound out', () => {
    expect(labels(of({ minAmount: '50,00' }), COMMA)).toContain('Over 50,00');
    expect(labels(of({ maxAmount: '200,00' }), COMMA)).toContain('Under 200,00');
    expect(labels(of({ minAmount: '50,00', maxAmount: '200,00' }), COMMA)).toContain(
      '50,00 to 200,00',
    );
    expect(labels(of({ minAmount: '1,2,3', maxAmount: '200,00' }), COMMA)).toContain(
      'Under 200,00',
    );
    expect(labels(of({ minAmount: '1,2,3' }), COMMA).slice(1)).toEqual(['Minimum not used: 1,2,3']);
  });

  it('removes just its own criterion', () => {
    const f = of({ side: 'expense', search: 'milk', accountIds: ['a1'] as never });
    const side = reportChips(f, NAMES, DEFAULT_MARKS).find((chip) => chip.key === 'side');
    expect(side?.remove?.(f)).toEqual({ ...f, side: 'all' });
    const cats = of({ categoryIds: ['c1'] as never, notTheseCategories: true });
    const chip = reportChips(cats, NAMES, DEFAULT_MARKS).find((c) => c.key === 'categories');
    expect(chip?.remove?.(cats)).toEqual({
      ...cats,
      categoryIds: [],
      subcategoryIds: [],
      notTheseCategories: false,
    });
  });
});

describe('deletedLineText', () => {
  it('writes the four forms with the noun of its group (stories 124, 125)', () => {
    expect(deletedLineText({ group: 'category', count: 'one', restorable: true })).toBe(
      'The chosen category was deleted. Restore it from Recently Deleted, or remove its chip.',
    );
    expect(deletedLineText({ group: 'book', count: 'several', restorable: true })).toBe(
      'Every chosen book was deleted. Restore them from Recently Deleted, or remove their chips.',
    );
    expect(deletedLineText({ group: 'book', count: 'one', restorable: false })).toBe(
      'The chosen book was deleted. Remove its chip to see entries.',
    );
    expect(deletedLineText({ group: 'category', count: 'several', restorable: false })).toBe(
      'Every chosen category was deleted. Remove their chips to see entries.',
    );
  });
});
