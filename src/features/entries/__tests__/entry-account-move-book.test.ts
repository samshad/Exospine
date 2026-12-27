import { currencyRegistry } from '@/components/domain';
import { testAccount, testBook, testCategory, testEntry } from '@/db/testing';
import {
  type Account,
  type AccountId,
  type BookId,
  type CategoryId,
  type CurrencyCode,
  type Entry,
  HOME_BOOK_ID,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { type EntryForm, formFromEntry } from '../model/entry-form';
import { withAccount, withBook } from '../model/entry-form-edits';

const cad = currencyRegistry.find('CAD' as CurrencyCode);
if (!cad.ok) throw new Error('CAD missing');
const { value: currency } = cad;

const home = testBook({ id: HOME_BOOK_ID, name: 'Home', kind: 'personal' });
const shop = testBook({ id: 'shop' as BookId, name: 'Shop' });
const side = testBook({ id: 'side' as BookId, name: 'Side' });
const old = testBook({ id: 'old' as BookId, name: 'Old', isArchived: true });
const books = [home, shop, side, old];

const account = (id: string, defaultBookId: BookId | null): Account => ({
  ...testAccount({ name: id }),
  id: id as AccountId,
  defaultBookId,
});
const personalVisa = account('personal-visa', null);
const plainCash = account('plain-cash', null);
const shopVisa = account('shop-visa', shop.id);
const sideBank = account('side-bank', side.id);
const oldBookCard = account('old-book-card', old.id);
const accounts = [personalVisa, plainCash, shopVisa, sideBank, oldBookCard];

const groceries = testCategory({ id: 'g' as CategoryId, name: 'Supplies' });

const savedOn = (on: Account, bookId: BookId): Entry =>
  testEntry({ accountId: on.id, bookId, categoryId: groceries.id });

function moved(stored: Entry, to: readonly Account[], start?: (form: EntryForm) => EntryForm) {
  const opened = formFromEntry(stored, currency, [groceries]);
  const ctx = { accounts, books, viewedBook: undefined, stored, copy: null };
  return to.reduce((form, next) => withAccount(form, next, ctx), start?.(opened) ?? opened);
}

describe('the Book of a saved Entry whose Account changes (02 §4.2.4)', () => {
  it('follows from an Account with no default Book to one with a default', () => {
    expect(moved(savedOn(personalVisa, HOME_BOOK_ID), [shopVisa]).bookId).toBe(shop.id);
  });

  it("follows when the Book was the old Account's default", () => {
    expect(moved(savedOn(shopVisa, shop.id), [sideBank]).bookId).toBe(side.id);
    expect(moved(savedOn(shopVisa, shop.id), [personalVisa]).bookId).toBe(HOME_BOOK_ID);
  });

  it("stays when it was set by hand, unlike the old Account's default", () => {
    expect(moved(savedOn(shopVisa, side.id), [personalVisa]).bookId).toBe(side.id);
  });

  it('stays when neither Account has a default Book', () => {
    expect(moved(savedOn(personalVisa, shop.id), [plainCash]).bookId).toBe(shop.id);
  });

  it('is the stored Book again after going there and back', () => {
    const stored = savedOn(personalVisa, side.id);
    expect(moved(stored, [shopVisa]).bookId).toBe(shop.id);
    expect(moved(stored, [shopVisa, personalVisa]).bookId).toBe(side.id);
  });

  it('stays when it was picked by hand in this edit', () => {
    const stored = savedOn(personalVisa, HOME_BOOK_ID);
    expect(moved(stored, [shopVisa], (form) => withBook(form, side.id)).bookId).toBe(side.id);
  });

  it("is Home, never the archived Book, when the new Account's default Book is archived", () => {
    expect(moved(savedOn(shopVisa, shop.id), [oldBookCard]).bookId).toBe(HOME_BOOK_ID);
  });

  it('stays when the old Account no longer exists', () => {
    const gone = account('gone', shop.id);
    expect(moved(savedOn(gone, shop.id), [plainCash]).bookId).toBe(shop.id);
    expect(moved(savedOn(gone, HOME_BOOK_ID), [shopVisa]).bookId).toBe(HOME_BOOK_ID);
  });

  it('follows on a copy whose old Account no longer exists', () => {
    const copy = savedOn(account('gone', shop.id), shop.id);
    const opened = formFromEntry(copy, currency, [groceries]);
    const ctx = { accounts, books, viewedBook: undefined, stored: null, copy };
    expect(withAccount(opened, plainCash, ctx).bookId).toBe(HOME_BOOK_ID);
  });

  it('stays on a loan row, which saves its stored Book (02 §4.8.11)', () => {
    const payment = { ...savedOn(personalVisa, HOME_BOOK_ID), kind: 'loan-payment' as const };
    expect(moved(payment, [shopVisa]).bookId).toBe(HOME_BOOK_ID);
  });
});
