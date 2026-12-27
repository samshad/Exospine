import { testAccount, testBook, testCategory } from '@/db/testing';
import {
  type AccountId,
  type BookId,
  type BreakdownRowKey,
  type CategoryId,
  type CivilDate,
  DEFAULT_MARKS,
  HOME_BOOK_ID,
  type NumberMarks,
  type TaxRate,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { breakdownLabel, type BreakdownNames, isDeletedRow } from '../model/breakdown-view';

const FOOD = testCategory({ id: 'food' as CategoryId, name: 'Food' });
const COFFEE = testCategory({
  id: 'coffee' as CategoryId,
  name: 'Coffee',
  parentId: FOOD.id,
});
const NAMES: BreakdownNames = {
  categories: [FOOD, COFFEE],
  accounts: [
    testAccount({ id: 'cash' as AccountId, name: 'Cash' }),
    testAccount({ id: 'visa' as AccountId, name: 'Visa', last4: '1234' }),
  ],
  books: [testBook({ id: 'shop' as BookId, name: 'Shop', isArchived: true })],
  marks: DEFAULT_MARKS,
  groupBy: 'account',
};
const label = (key: BreakdownRowKey, over: Partial<BreakdownNames> = {}) =>
  breakdownLabel(key, { ...NAMES, ...over });
const rate = (thousandths: number) => thousandths as TaxRate;

describe('breakdownLabel', () => {
  it('names a Subcategory by its path, and by its name alone under Group by Main category', () => {
    const key: BreakdownRowKey = { kind: 'subcategory', mainId: FOOD.id, id: COFFEE.id };
    expect(label(key)).toBe('Food › Coffee');
    expect(label(key, { groupBy: 'main-category' })).toBe('Coffee');
  });

  it('shows one "No subcategory" row for entries with no Subcategory', () => {
    expect(label({ kind: 'subcategory', mainId: FOOD.id, id: null })).toBe('No subcategory');
    expect(label({ kind: 'subcategory', mainId: null, id: null })).toBe('No subcategory');
  });

  it('reads a missing Category, Account and Book as deleted, a null Account as "No account"', () => {
    expect(label({ kind: 'category', id: 'gone' as CategoryId })).toBe('Deleted category');
    expect(label({ kind: 'subcategory', mainId: FOOD.id, id: 'gone' as CategoryId })).toBe(
      'Deleted category',
    );
    expect(label({ kind: 'account', id: 'gone' as AccountId })).toBe('Deleted account');
    expect(label({ kind: 'account', id: null })).toBe('No account');
    expect(label({ kind: 'book', id: 'gone' as BookId })).toBe('Deleted book');
    expect(label({ kind: 'category', id: null })).toBe('No category');
  });

  it('names Accounts with their last digits and Books by name, archived ones too', () => {
    expect(label({ kind: 'account', id: 'visa' as AccountId })).toBe('Visa ••1234');
    expect(label({ kind: 'book', id: HOME_BOOK_ID })).toBe('Home');
    expect(label({ kind: 'book', id: 'shop' as BookId })).toBe('Shop');
  });

  it('writes Month, Quarter and Year rows as periods', () => {
    expect(label({ kind: 'month', from: '2026-11-01' as CivilDate })).toBe('Nov 2026');
    expect(label({ kind: 'quarter', from: '2026-04-01' as CivilDate })).toBe('Q2 2026');
    expect(label({ kind: 'year', from: '2026-01-01' as CivilDate })).toBe('2026');
  });

  it('writes a tax row as stored, through the number marks', () => {
    const tax = (l: string | null, r: number | null, hasTax = true): BreakdownRowKey => ({
      kind: 'tax',
      label: l,
      rate: r === null ? null : rate(r),
      hasTax,
    });
    const comma: NumberMarks = { decimal: ',', thousands: '.' };
    expect(label(tax('HST', 14000))).toBe('HST 14%');
    expect(label(tax('QST', 14975))).toBe('QST 14.975%');
    expect(label(tax('QST', 14975), { marks: comma })).toBe('QST 14,975%');
    expect(label(tax(null, 13000))).toBe('Tax 13%');
    expect(label(tax('', 13000))).toBe('Tax 13%');
    expect(label(tax('', null))).toBe('Tax');
    expect(label(tax('Hand tax', null))).toBe('Hand tax');
    expect(label(tax(null, null, false))).toBe('No tax');
  });
});

describe('isDeletedRow', () => {
  it('is true only for a row whose record is not loaded', () => {
    expect(isDeletedRow({ kind: 'category', id: 'gone' as CategoryId }, NAMES)).toBe(true);
    expect(isDeletedRow({ kind: 'category', id: FOOD.id }, NAMES)).toBe(false);
    expect(isDeletedRow({ kind: 'account', id: 'gone' as AccountId }, NAMES)).toBe(true);
    expect(isDeletedRow({ kind: 'account', id: null }, NAMES)).toBe(false);
    expect(isDeletedRow({ kind: 'book', id: HOME_BOOK_ID }, NAMES)).toBe(false);
    expect(isDeletedRow({ kind: 'book', id: 'shop' as BookId }, NAMES)).toBe(false);
    expect(isDeletedRow({ kind: 'book', id: 'gone' as BookId }, NAMES)).toBe(true);
    expect(isDeletedRow({ kind: 'month', from: '2026-11-01' as CivilDate }, NAMES)).toBe(false);
  });
});
