import { describe, expect, it } from 'vitest';

import {
  deletedGroupLines,
  EMPTY_REPORT_FILTER,
  parseAccountId,
  parseBookId,
  noBusinessBooksLeft,
  parseCategoryId,
  chosenAccountCurrencies,
  unusedCurrencies,
  type KnownIds,
  type RecentlyDeletedItem,
  type ReportFilter,
} from '../..';
import { account, EUR, USD } from '../../__tests__/standard-entry-fixtures';
import { must } from '../../entries/__tests__/transfer-fixtures';
import { entryItem } from '../../recently-deleted/__tests__/fixtures';

const acct = (id: string) => must(parseAccountId(id));
const cat = (id: string) => must(parseCategoryId(id));
const book = (id: string) => must(parseBookId(id));
const f = (over: Partial<ReportFilter>): ReportFilter => ({ ...EMPTY_REPORT_FILTER, ...over });
const known = (over: Partial<Record<keyof KnownIds, string[]>> = {}): KnownIds => ({
  accountIds: new Set(over.accountIds ?? ['cash']),
  categoryIds: new Set(over.categoryIds ?? ['food']),
  bookIds: new Set(over.bookIds ?? ['studio']),
});
const item = (over: Partial<RecentlyDeletedItem>): RecentlyDeletedItem => ({
  ...entryItem(),
  ...over,
});

describe('deletedGroupLines', () => {
  it('has no line when nothing chosen is gone, or when one chosen item is still there', () => {
    expect(deletedGroupLines(f({ accountIds: [acct('cash')] }), known(), [])).toEqual([]);
    expect(deletedGroupLines(f({ accountIds: [acct('cash'), acct('gone')] }), known(), [])).toEqual(
      [],
    );
    expect(deletedGroupLines(EMPTY_REPORT_FILTER, known(), [])).toEqual([]);
  });

  it('says one or several, and gone for good when nothing is in Recently Deleted', () => {
    expect(deletedGroupLines(f({ accountIds: [acct('x')] }), known(), [])).toEqual([
      { group: 'account', count: 'one', restorable: false },
    ]);
    expect(deletedGroupLines(f({ accountIds: [acct('x'), acct('y')] }), known(), [])).toEqual([
      { group: 'account', count: 'several', restorable: false },
    ]);
  });

  it('is restorable only when every chosen item is in Recently Deleted', () => {
    const both = f({ accountIds: [acct('x'), acct('y')] });
    const x = item({ itemType: 'account', itemId: 'x' });
    const y = item({ itemType: 'account', itemId: 'y' });
    expect(deletedGroupLines(both, known(), [x, y])[0]?.restorable).toBe(true);
    expect(deletedGroupLines(both, known(), [x])[0]?.restorable).toBe(false);
  });

  it('does not mistake an item of another type for the Account', () => {
    const wrong = item({ itemType: 'book', itemId: 'x' });
    expect(deletedGroupLines(f({ accountIds: [acct('x')] }), known(), [wrong])[0]?.restorable).toBe(
      false,
    );
  });

  it('reads a Category and a Subcategory deleted with its main as restorable', () => {
    const bin = item({ itemType: 'category', itemId: 'food', categoryIds: ['food', 'coffee'] });
    const lines = deletedGroupLines(
      f({ categoryIds: [cat('food')], subcategoryIds: [cat('coffee')] }),
      known({ categoryIds: [] }),
      [bin],
    );
    expect(lines).toEqual([{ group: 'category', count: 'one', restorable: true }]);
    const sub = deletedGroupLines(
      f({ subcategoryIds: [cat('coffee')] }),
      known({ categoryIds: [] }),
      [bin],
    );
    expect(sub).toEqual([{ group: 'category', count: 'one', restorable: true }]);
  });

  it('does not treat an Account item default Book as a deleted Book', () => {
    const accountItem = item({ itemType: 'account', itemId: 'cash', bookIds: ['studio'] });
    expect(
      deletedGroupLines(f({ books: [book('studio')] }), known({ bookIds: [] }), [accountItem]),
    ).toEqual([{ group: 'book', count: 'one', restorable: false }]);
    const bookItem = item({ itemType: 'book', itemId: 'studio' });
    expect(
      deletedGroupLines(f({ books: [book('studio')] }), known({ bookIds: [] }), [bookItem]),
    ).toEqual([{ group: 'book', count: 'one', restorable: true }]);
  });

  it('never calls Home or Business deleted, and reports each group on its own', () => {
    expect(
      deletedGroupLines(f({ books: ['home', 'business'] }), known({ bookIds: [] }), []),
    ).toEqual([]);
    const lines = deletedGroupLines(
      f({ accountIds: [acct('x')], categoryIds: [cat('y')], books: [book('z')] }),
      known({ accountIds: [], categoryIds: [], bookIds: [] }),
      [],
    );
    expect(lines.map((l) => l.group)).toEqual(['account', 'category', 'book']);
  });
});

describe('noBusinessBooksLeft', () => {
  const home = [{ kind: 'personal' as const }];
  const withBusiness = [...home, { kind: 'business' as const }];

  it('is true for a Business pick when no Business Book exists', () => {
    expect(noBusinessBooksLeft(f({ books: ['business'] }), home)).toBe(true);
    expect(noBusinessBooksLeft(f({ books: ['business', book('gone')] }), home)).toBe(true);
  });

  it('is false while a Business Book exists, Home is also picked, or Business is not picked', () => {
    expect(noBusinessBooksLeft(f({ books: ['business'] }), withBusiness)).toBe(false);
    expect(noBusinessBooksLeft(f({ books: ['home', 'business'] }), home)).toBe(false);
    expect(noBusinessBooksLeft(f({ books: [] }), home)).toBe(false);
    expect(noBusinessBooksLeft(f({ books: [book('gone')] }), home)).toBe(false);
  });
});

describe('unusedCurrencies', () => {
  const accounts = [
    account({ id: acct('cash'), currency: USD }),
    account({ id: acct('euro'), currency: EUR }),
  ];

  it('is empty while no Account is chosen', () => {
    expect(unusedCurrencies(f({ currencies: [EUR] }), accounts)).toEqual([]);
  });

  it('lists chosen currencies that no chosen Account uses', () => {
    const filter = f({ accountIds: [acct('cash')], currencies: [USD, EUR] });
    expect(unusedCurrencies(filter, accounts)).toEqual([EUR]);
    expect(
      unusedCurrencies(
        f({ accountIds: [acct('cash'), acct('euro')], currencies: [USD, EUR] }),
        accounts,
      ),
    ).toEqual([]);
  });

  it('names no currency once every chosen Account is deleted (the deleted line says why)', () => {
    expect(
      unusedCurrencies(f({ accountIds: [acct('gone')], currencies: [USD] }), accounts),
    ).toEqual([]);
  });

  it('still compares against the chosen Accounts that exist', () => {
    const filter = f({ accountIds: [acct('gone'), acct('cash')], currencies: [USD, EUR] });
    expect(unusedCurrencies(filter, accounts)).toEqual([EUR]);
  });
});

describe('chosenAccountCurrencies', () => {
  const accounts = [account({ id: acct('cash'), currency: USD })];

  it('is null with no Account chosen or none of them left', () => {
    expect(chosenAccountCurrencies([], accounts)).toBeNull();
    expect(chosenAccountCurrencies([acct('gone')], accounts)).toBeNull();
  });

  it('is the currencies of the chosen Accounts that exist', () => {
    expect(chosenAccountCurrencies([acct('gone'), acct('cash')], accounts)).toEqual(new Set([USD]));
  });
});
