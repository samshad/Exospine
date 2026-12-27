import { describe, expect, it } from 'vitest';
import { parseAccountId, validateStandardEntry, type EntryContext, type Entry } from '../..';
import { account, category, EUR, standardEntry } from '../../__tests__/standard-entry-fixtures';

const food = category('food');
const sub = category('veg', { parentId: food.id });
const base: EntryContext = {
  accounts: [account()],
  categories: [food, sub],
  books: [],
  stored: null,
};

function problems(entry: Entry, ctx: EntryContext = base): readonly string[] {
  const r = validateStandardEntry(entry, ctx);
  return r.ok ? [] : r.error;
}

describe('validateStandardEntry', () => {
  it('accepts a good Entry, with or without a Subcategory', () => {
    expect(validateStandardEntry(standardEntry(), base).ok).toBe(true);
    expect(problems(standardEntry({ subcategoryId: sub.id }))).toEqual([]);
  });

  it('checks the amount and time', () => {
    expect(problems(standardEntry({ amount: 1.5 as Entry['amount'] }))).toEqual(['amount-invalid']);
    expect(problems(standardEntry({ amount: -1 as Entry['amount'] }))).toEqual(['amount-invalid']);
    expect(problems(standardEntry({ amount: (2 ** 53) as Entry['amount'] }))).toEqual([
      'amount-invalid',
    ]);
    expect(problems(standardEntry({ timeOfDay: 86_400 }))).toEqual(['time-invalid']);
    expect(problems(standardEntry({ timeOfDay: -1 }))).toEqual(['time-invalid']);
    expect(problems(standardEntry({ timeOfDay: 86_399 }))).toEqual([]);
  });

  it('limits title to 500 and note to 5,000', () => {
    expect(problems(standardEntry({ title: 'x'.repeat(500), note: 'x'.repeat(5000) }))).toEqual([]);
    expect(problems(standardEntry({ title: 'x'.repeat(501) }))).toEqual(['title-too-long']);
    expect(problems(standardEntry({ note: 'x'.repeat(5001) }))).toEqual(['note-too-long']);
  });

  it('checks the Account', () => {
    expect(problems(standardEntry({ accountId: null }))).toEqual(['account-required']);
    const other = parseAccountId('nope');
    if (!other.ok) throw new Error('fixture');
    expect(problems(standardEntry({ accountId: other.value }))).toEqual(['account-missing']);
    expect(problems(standardEntry({ currency: EUR }))).toEqual(['account-currency-differs']);
    const closed = { ...base, accounts: [account({ isClosed: true })] };
    expect(problems(standardEntry(), closed)).toEqual(['account-closed']);
  });

  it('checks the Category', () => {
    expect(problems(standardEntry({ categoryId: null }))).toEqual(['category-required']);
    expect(problems(standardEntry({ categoryId: category('zz').id }))).toEqual([
      'category-missing',
    ]);
    expect(problems(standardEntry({ categoryId: sub.id }))).toEqual(['category-not-main']);
    const archived = { ...base, categories: [{ ...food, isArchived: true }, sub] };
    expect(problems(standardEntry(), archived)).toEqual(['category-archived']);
  });

  it('checks the Subcategory', () => {
    expect(problems(standardEntry({ subcategoryId: category('zz').id }))).toEqual([
      'subcategory-missing',
    ]);
    const elsewhere = category('other-sub', { parentId: category('other').id });
    const ctx = { ...base, categories: [food, sub, category('other'), elsewhere] };
    expect(problems(standardEntry({ subcategoryId: elsewhere.id }), ctx)).toEqual([
      'subcategory-not-under-category',
    ]);
    expect(problems(standardEntry({ subcategoryId: food.id }))).toEqual([
      'subcategory-not-under-category',
    ]);
    const archived = { ...base, categories: [food, { ...sub, isArchived: true }] };
    expect(problems(standardEntry({ subcategoryId: sub.id }), archived)).toEqual([
      'subcategory-archived',
    ]);
  });

  it('keeps the equivalent amount and currency as a pair', () => {
    const eq = 500 as Entry['amount'];
    expect(problems(standardEntry({ equivalentAmount: eq }))).toEqual(['equivalent-incomplete']);
    expect(problems(standardEntry({ equivalentCurrency: EUR }))).toEqual(['equivalent-incomplete']);
    expect(problems(standardEntry({ equivalentAmount: eq, equivalentCurrency: EUR }))).toEqual([]);
  });

  it('allows a closed Account or archived Category the stored Entry already uses', () => {
    const stored = standardEntry({ subcategoryId: sub.id });
    const ctx: EntryContext = {
      accounts: [account({ isClosed: true })],
      categories: [
        { ...food, isArchived: true },
        { ...sub, isArchived: true },
      ],
      books: [],
      stored,
    };
    expect(problems(stored, ctx)).toEqual([]);
    const moved = standardEntry({ categoryId: category('zz').id });
    expect(problems(moved, ctx)).toEqual(['category-missing']);
  });

  it('lists every problem at once, in order', () => {
    const bad = standardEntry({
      amount: -1 as Entry['amount'],
      timeOfDay: 90_000,
      title: 'x'.repeat(501),
      note: 'x'.repeat(5001),
      accountId: null,
      categoryId: null,
      equivalentAmount: 1 as Entry['amount'],
    });
    expect(problems(bad)).toEqual([
      'amount-invalid',
      'time-invalid',
      'title-too-long',
      'note-too-long',
      'account-required',
      'category-required',
      'equivalent-incomplete',
    ]);
  });
});
