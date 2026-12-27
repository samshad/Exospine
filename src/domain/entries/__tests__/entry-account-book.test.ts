import { describe, expect, it } from 'vitest';

import { bookAfterAccountMove, type Entry, HOME_BOOK_ID, newTransfer } from '../..';
import { acc, biz, input, must } from './transfer-fixtures';

describe('bookAfterAccountMove', () => {
  const work = biz('work');
  const shop = biz('shop');
  const old = acc('chequing', { defaultBookId: work.id });
  const withDefault = acc('savings', { defaultBookId: shop.id });
  const noDefault = acc('cash');
  const books = [work, shop];
  const ctx = { accounts: [old, withDefault, noDefault], books, viewedBook: undefined };
  const [out] = must(newTransfer(input({ from: old, books })));
  const stored: Entry = { ...out, kind: 'standard' };

  it("follows to the new Account's default when the Book was the old one's", () => {
    expect(bookAfterAccountMove(stored, withDefault, ctx)).toBe(shop.id);
  });

  it('stays when it was set by hand', () => {
    const handSet = { ...stored, bookId: HOME_BOOK_ID };
    expect(bookAfterAccountMove(handSet, withDefault, ctx)).toBe(HOME_BOOK_ID);
  });

  it('takes the viewed Book, else Home, when the new Account has no default', () => {
    expect(bookAfterAccountMove(stored, noDefault, { ...ctx, viewedBook: shop })).toBe(shop.id);
    expect(bookAfterAccountMove(stored, noDefault, ctx)).toBe(HOME_BOOK_ID);
  });

  it('stays on a loan row', () => {
    const payment: Entry = { ...stored, kind: 'loan-payment' };
    expect(bookAfterAccountMove(payment, withDefault, ctx)).toBe(work.id);
  });
});
