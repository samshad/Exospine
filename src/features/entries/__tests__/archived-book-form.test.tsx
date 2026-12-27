import { currencyRegistry } from '@/components/domain';
import { testAccount, testBook, testCategory, testLoan } from '@/db/testing';
import { BOOK_REFUSED_TEXT, type BookId, type CivilDate, type CurrencyCode } from '@/domain';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { EntryExtraFields } from '../components/EntryExtraFields';
import { TransferFields } from '../components/TransferFields';
import { buildEntryFromForm, type EntryBuildContext, initialNewForm } from '../model/entry-form';
import { clearTransferErrors } from '../model/transfer-editor-data';
import { toTransfer } from '../model/transfer-form';
import { ctx as transferCtx, form as transferForm, usd } from './transfer-form-fixtures';

const found = currencyRegistry.find('CAD' as CurrencyCode);
if (!found.ok) throw new Error('CAD missing');
const cad = found.value;
const old = testBook({ id: 'old' as BookId, name: 'Old Shop', isArchived: true });
const shop = testBook({ id: 'shop' as BookId, name: 'Shop' });
const cash = testAccount({ currency: cad.code });
const food = testCategory();
const loan = testLoan({ startMode: 'account' });

const ctx: EntryBuildContext = {
  accounts: [cash],
  categories: [food],
  loans: [loan],
  books: [shop, old],
  fallbackCurrency: cad,
  currencyOf: () => cad,
  id: 'e1' as EntryBuildContext['id'],
  now: 5000 as EntryBuildContext['now'],
  stored: null,
  viewedBook: undefined,
};
const form = {
  ...initialNewForm({
    today: '2026-12-12' as CivilDate,
    defaultAccountId: cash.id,
    bookId: old.id,
  }),
  amountText: '5',
  categoryId: food.id,
};

describe('Save with an archived Book', () => {
  it('puts the reason under Book for a new Entry', () => {
    expect(buildEntryFromForm(form, ctx, {})).toEqual({
      ok: false,
      error: { book: BOOK_REFUSED_TEXT },
    });
  });

  it('puts the reason under Book for a new payment to a Loan', () => {
    const patch = { kind: 'loan-payment', loanId: loan.id, categoryId: null } as const;
    expect(buildEntryFromForm(form, ctx, patch)).toEqual({
      ok: false,
      error: { book: BOOK_REFUSED_TEXT },
    });
    expect(buildEntryFromForm({ ...form, bookId: shop.id }, ctx, patch).ok).toBe(true);
  });

  it('puts the reason under the Book of the right half', () => {
    const books = [shop, old];
    const save = (over: Parameters<typeof transferForm>[0]) =>
      toTransfer(transferForm(over), { ...transferCtx, books });
    expect(save({ fromBookId: old.id })).toEqual({ ok: false, error: { book: BOOK_REFUSED_TEXT } });
    expect(save({ toBookId: old.id })).toEqual({ ok: false, error: { toBook: BOOK_REFUSED_TEXT } });
  });

  it('forgets the reason once that half may have another Book', () => {
    const errors = { book: 'a', toBook: 'b' };
    expect(clearTransferErrors(errors, { fromBookId: shop.id })).toEqual({ toBook: 'b' });
    expect(clearTransferErrors(errors, { toBookId: shop.id })).toEqual({ book: 'a' });
    expect(clearTransferErrors(errors, { toId: null })).toEqual({ book: 'a' });
    expect(clearTransferErrors(errors, { title: 'x' })).toEqual(errors);
  });
});

describe('the Book fields show the reason', () => {
  it('on the Entry form', () => {
    const data = {
      form,
      errors: { book: BOOK_REFUSED_TEXT },
      books: [shop, old],
      categories: [],
      view: { modeText: 'Balance Correction', editable: new Set(['book']) },
    };
    render(<EntryExtraFields data={data as never} slot={() => null} />);
    expect(screen.getByRole('combobox', { name: 'Book' })).toHaveAccessibleDescription(
      BOOK_REFUSED_TEXT,
    );
  });

  it.each([
    ['book', 'From Book', 'To Book'],
    ['toBook', 'To Book', 'From Book'],
  ])('on the Transfer form, error %s under %s', (key, at, notAt) => {
    const data = {
      form: transferForm(),
      errors: { [key]: BOOK_REFUSED_TEXT },
      accounts: transferCtx.accounts,
      targets: [],
      books: [shop, old],
      fromBook: old.id,
      toBook: old.id,
      showBooks: true,
      today: '2026-12-12',
    };
    render(<TransferFields data={data as never} currency={usd} slot={() => null} />);
    expect(screen.getByRole('combobox', { name: at })).toHaveAccessibleDescription(
      BOOK_REFUSED_TEXT,
    );
    expect(screen.getByRole('combobox', { name: notAt })).not.toHaveAccessibleDescription();
  });
});
