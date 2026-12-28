import { describe, expect, it } from 'vitest';

import {
  ALL_BOOKS_SCOPE,
  countsInReturnTotals,
  HOME_BOOK_ID,
  isTaxBookOffered,
  minorUnits,
  RETURN_ENTRY_KINDS,
  taxBookIds,
  taxBookPick,
  taxBookScope,
  TAXED_ENTRY_KINDS,
  taxLabelOf,
  type Book,
  type BookScope,
  type CountableEntry,
  type TaxBookPick,
} from '../..';
import { USD } from '../../__tests__/standard-entry-fixtures';
import { must } from '../../entries/__tests__/transfer-fixtures';
import { bookId as id, home, odd, old, shop, studio } from './tax-period-fixtures';

const two = [home, shop, studio, old, odd];
const one = [home, shop];
const archivedOnly = [home, old];
const homeOnly = [home];
const unknownOnly = [home, odd];

const entry = (over: Partial<CountableEntry> = {}): CountableEntry => ({
  amount: must(minorUnits(100)),
  currency: USD,
  direction: 'outflow',
  status: 'posted',
  loanInterestAmount: null,
  kind: 'standard',
  categoryKind: 'expense',
  tax: null,
  ...over,
});

describe('what counts in a return', () => {
  it('names the kinds that count and the kinds that carry tax', () => {
    expect(RETURN_ENTRY_KINDS).toEqual(['standard', 'loan-payment']);
    expect(TAXED_ENTRY_KINDS).toEqual(['standard']);
  });

  it('counts a Posted Standard Entry and a Posted Loan Payment with a side', () => {
    expect(countsInReturnTotals(entry())).toBe(true);
    expect(countsInReturnTotals(entry({ kind: 'loan-payment' }))).toBe(true);
  });

  it.each([
    ['Scheduled', { status: 'scheduled' as const }],
    ['Skipped', { status: 'skipped' as const }],
    ['Loan Forgiveness', { kind: 'loan-forgiveness' as const }],
    ['Loan Principal', { kind: 'loan-principal' as const }],
    ['a Transfer', { kind: 'transfer' as const }],
    ['a Balance Correction', { kind: 'balance-correction' as const }],
    ['an Entry with no Category', { categoryKind: null }],
  ])('does not count %s', (_name, over) => {
    expect(countsInReturnTotals(entry(over))).toBe(false);
  });

  it('reads an empty tax label as no label', () => {
    expect(taxLabelOf('')).toBeNull();
    expect(taxLabelOf(null)).toBeNull();
    expect(taxLabelOf('VAT')).toBe('VAT');
  });
});

describe('the Book choice', () => {
  it.each<[string, BookScope, readonly Book[], TaxBookPick]>([
    ['All', ALL_BOOKS_SCOPE, two, 'all'],
    ['Home', { kind: 'one', bookId: HOME_BOOK_ID }, two, 'home'],
    ['all business Books', { kind: 'all-except', bookId: HOME_BOOK_ID }, two, 'business'],
    ['one business Book', { kind: 'one', bookId: shop.id }, two, shop.id],
    ['the only business Book', { kind: 'all-except', bookId: HOME_BOOK_ID }, one, 'business'],
    ['a gone Book', { kind: 'one', bookId: id('gone') }, two, 'all'],
    ['an archived Book', { kind: 'one', bookId: old.id }, two, 'all'],
    ['the only Book by id', { kind: 'one', bookId: shop.id }, one, 'all'],
    ['every Book but another', { kind: 'all-except', bookId: shop.id }, two, 'all'],
    ['a Book of unknown kind', { kind: 'one', bookId: odd.id }, two, 'all'],
    ['All with only a Book of unknown kind', ALL_BOOKS_SCOPE, unknownOnly, 'home'],
    ['All with no Business Book', ALL_BOOKS_SCOPE, homeOnly, 'home'],
    [
      'business with no Business Book',
      { kind: 'all-except', bookId: HOME_BOOK_ID },
      homeOnly,
      'home',
    ],
    ['All with only archived ones', ALL_BOOKS_SCOPE, archivedOnly, 'business'],
    [
      'Home with only archived ones',
      { kind: 'one', bookId: HOME_BOOK_ID },
      archivedOnly,
      'business',
    ],
  ])('follows the top bar: %s', (_name, scope, books, pick) => {
    expect(taxBookPick(scope, books)).toBe(pick);
  });

  it.each<[TaxBookPick, readonly Book[]]>([
    ['all', two],
    ['home', two],
    ['business', two],
    [shop.id, two],
    [studio.id, two],
    ['all', one],
    ['home', one],
    ['business', one],
    ['home', homeOnly],
    ['business', archivedOnly],
  ])('goes to a scope and back: %s', (pick, books) => {
    expect(isTaxBookOffered(pick, books)).toBe(true);
    expect(taxBookPick(taxBookScope(pick), books)).toBe(pick);
  });

  it('shows all business Books as every Book but Home on the switch', () => {
    expect(taxBookScope('business')).toEqual({ kind: 'all-except', bookId: HOME_BOOK_ID });
  });

  it.each<[string, TaxBookPick, readonly Book[]]>([
    ['a gone Book', id('gone'), two],
    ['an archived Book', old.id, two],
    ['an archived Book by id with no active one', old.id, archivedOnly],
    ['a Book of unknown kind', odd.id, two],
    ['business with only a Book of unknown kind', 'business', unknownOnly],
    ['the only Book by id', shop.id, one],
    ['All with no Business Book', 'all', homeOnly],
    ['business with no Business Book', 'business', homeOnly],
    ['All with only archived ones', 'all', archivedOnly],
    ['Home with only archived ones', 'home', archivedOnly],
  ])('refuses %s', (_name, pick, books) => {
    expect(isTaxBookOffered(pick, books)).toBe(false);
  });

  it('means Home plus every business Book, archived included, by All', () => {
    expect(taxBookIds('all', two)).toEqual([HOME_BOOK_ID, shop.id, studio.id, old.id]);
    expect(taxBookIds('all', two)).not.toContain(odd.id);
  });

  it('gives the Books of the other picks', () => {
    expect(taxBookIds('home', two)).toEqual([HOME_BOOK_ID]);
    expect(taxBookIds('business', two)).toEqual([shop.id, studio.id, old.id]);
    expect(taxBookIds(studio.id, two)).toEqual([studio.id]);
  });
});
