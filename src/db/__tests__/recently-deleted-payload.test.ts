// @vitest-environment node
import type { Account, Book, BudgetId, Category, ItemPayload, MinorUnits } from '@/domain';
import { describe, expect, it } from 'vitest';

import { payloadFromJson, payloadToJson } from '../repositories/recently-deleted-payload';
import { testEntry } from '../testing/entry-fixture';

const account = {
  id: 'a1',
  name: 'Wallet',
  type: 'cash',
  last4: null,
  currency: 'USD',
  defaultBookId: 'home',
  colour: 3,
  sortOrder: 1,
  isDefault: false,
  isClosed: true,
} as Account;
const book = {
  id: 'b1',
  name: 'Shop',
  kind: 'business',
  colour: null,
  icon: null,
  sortOrder: 2,
  isDefault: false,
  isArchived: false,
} as Book;
const category = {
  id: 'c1',
  name: 'Food',
  kind: 'expense',
  parentId: null,
  colour: null,
  icon: null,
  emoji: '🍔',
  sortOrder: 0,
  isArchived: false,
} as Category;

const roundTrip = (payload: ItemPayload) => payloadFromJson(payloadToJson(payload));

describe('bin payload JSON', () => {
  it('reads an Account, Book and Category payload back as written', () => {
    expect(roundTrip({ type: 'account', account })).toEqual({ type: 'account', account });
    expect(roundTrip({ type: 'book', book })).toEqual({ type: 'book', book });
    const whole: ItemPayload = {
      type: 'category',
      category,
      subcategories: [{ ...category, id: 'c2' as Category['id'], parentId: category.id }],
      savedTitles: [],
      limits: [
        {
          budgetId: 'b1' as BudgetId,
          categoryId: category.id,
          limitAmount: 5000 as MinorUnits,
          limitShare: null,
        },
      ],
    };
    expect(roundTrip(whole)).toEqual(whole);
  });

  it('reads a Category item saved without limits as carrying none', () => {
    const old = JSON.stringify({ type: 'category', category, subcategories: [], savedTitles: [] });
    expect(payloadFromJson(old)).toEqual({
      type: 'category',
      category,
      subcategories: [],
      savedTitles: [],
      limits: [],
    });
    expect(
      payloadFromJson(
        JSON.stringify({
          type: 'category',
          category,
          subcategories: [],
          savedTitles: [],
          limits: [{ budget_id: 1 }],
        }),
      ),
    ).toBeNull();
  });

  it('refuses a payload with a wrong or missing field', () => {
    const bad = (payload: unknown) => payloadFromJson(JSON.stringify(payload));
    expect(bad({ type: 'account', account: { ...account, type: 'vault' } })).toBeNull();
    expect(bad({ type: 'account', account: { ...account, isClosed: 'yes' } })).toBeNull();
    expect(bad({ type: 'account', account: { ...account, currency: 12 } })).toBeNull();
    expect(bad({ type: 'account' })).toBeNull();
    expect(bad({ type: 'book', book: { ...book, name: null } })).toBeNull();
    expect(
      bad({ type: 'category', category, subcategories: [{ id: 1 }], savedTitles: [], limits: [] }),
    ).toBeNull();
    expect(bad({ type: 'category', category, subcategories: [] })).toBeNull();
    expect(bad({ type: 'entry', rows: [{ id: 'e1' }] })).toBeNull();
    expect(payloadFromJson('not json')).toBeNull();
  });

  it('refuses an Entry row whose cell has the wrong type', () => {
    const entry = testEntry();
    expect(roundTrip({ type: 'entry', entry })).toEqual({ type: 'entry', entry });
    const stored = JSON.parse(payloadToJson({ type: 'entry', entry })) as { rows: object[] };
    const withCell = (column: string, cell: unknown) =>
      payloadFromJson(
        JSON.stringify({ type: 'entry', rows: [{ ...stored.rows[0], [column]: cell }] }),
      );
    expect(withCell('account_id', 7)).toBeNull();
    expect(withCell('time_of_day', 'noon')).toBeNull();
  });
});
