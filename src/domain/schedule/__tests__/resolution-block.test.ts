import { describe, expect, it } from 'vitest';
import { parseAccountId, resolutionBlock } from '../..';
import { account, category, standardEntry } from '../../__tests__/standard-entry-fixtures';
import { homeBook } from './schedule-fixtures';

const open = { accounts: [account()], books: [homeBook()], categories: [category('food')] };

describe('resolutionBlock', () => {
  it('is null when nothing blocks the row', () => {
    expect(resolutionBlock([standardEntry()], open)).toBeNull();
  });

  it('names a Closed Account first, then an archived Book, Category, Subcategory', () => {
    const row = standardEntry({ subcategoryId: category('snacks').id });
    const snacks = category('snacks', { isArchived: true, parentId: category('food').id });
    const everything = {
      accounts: [account({ isClosed: true })],
      books: [homeBook({ isArchived: true })],
      categories: [category('food', { isArchived: true }), snacks],
    };
    expect(resolutionBlock([row], everything)).toBe('account-closed');
    expect(resolutionBlock([row], { ...everything, accounts: [account()] })).toBe('book-archived');
    expect(
      resolutionBlock([row], { ...everything, accounts: [account()], books: [homeBook()] }),
    ).toBe('category-archived');
    expect(
      resolutionBlock([row], {
        ...everything,
        accounts: [account()],
        books: [homeBook()],
        categories: [category('food'), snacks],
      }),
    ).toBe('subcategory-archived');
  });

  it('blocks a Balance Correction after a Closed Account and before an archived Book (#714)', () => {
    const row = standardEntry({ kind: 'balance-correction', categoryId: null });
    const archived = { ...open, books: [homeBook({ isArchived: true })] };
    expect(resolutionBlock([row], open)).toBe('balance-correction');
    expect(resolutionBlock([row], archived)).toBe('balance-correction');
    expect(resolutionBlock([row], { ...archived, accounts: [account({ isClosed: true })] })).toBe(
      'account-closed',
    );
  });

  it('checks every Transfer half, so a Closed Account on the second half blocks (story 73)', () => {
    const from = standardEntry();
    const acc2 = parseAccountId('acc2');
    if (!acc2.ok) throw new Error('fixture');
    const other = account({ id: acc2.value, isClosed: true });
    const to = standardEntry({ accountId: other.id });
    expect(resolutionBlock([from, to], { ...open, accounts: [account(), other] })).toBe(
      'account-closed',
    );
  });

  it('does not block on an Account or Book that is not loaded', () => {
    expect(
      resolutionBlock([standardEntry()], { accounts: [], books: [], categories: [] }),
    ).toBeNull();
  });
});
