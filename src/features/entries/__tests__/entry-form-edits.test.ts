import { currencyRegistry } from '@/components/domain';
import { testBook, testCategory, testEntry } from '@/db/testing';
import {
  type Account,
  type AccountId,
  type BookId,
  type CategoryId,
  type CivilDate,
  type CurrencyInfo,
  type CurrencyCode,
  HOME_BOOK_ID,
  type MinorUnits,
  newEntryBook,
  subcategoryChoices,
  type UtcMillis,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import {
  buildEntryFromForm,
  type EntryBuildContext,
  formFromEntry,
  initialNewForm,
} from '../model/entry-form';
import {
  afterSaveAndAddAnother,
  withAccount,
  withBook,
  withCategory,
  withEditTime,
  withMode,
  withOriginalDate,
} from '../model/entry-form-edits';
import { entrySavedText } from '../model/entry-saved-text';

const found = currencyRegistry.find('CAD' as CurrencyCode);
if (!found.ok) throw new Error('CAD missing');
const cad: CurrencyInfo = found.value;
const shop = testBook({ id: 'shop' as BookId, name: 'Shop' });
const cash: Account = {
  id: 'cash' as AccountId,
  name: 'Cash',
  type: 'cash',
  last4: null,
  currency: 'CAD' as CurrencyCode,
  defaultBookId: null,
  colour: null,
  sortOrder: 0,
  isDefault: true,
  isClosed: false,
};
const groceries = testCategory({ id: 'g' as CategoryId, name: 'Groceries' });
const salary = testCategory({ id: 's' as CategoryId, name: 'Salary', kind: 'income' });
const snacks = testCategory({ id: 'sn' as CategoryId, name: 'Snacks', parentId: groceries.id });

function ctx(over: Partial<EntryBuildContext> = {}): EntryBuildContext {
  return {
    accounts: [cash],
    categories: [groceries, salary, snacks],
    books: [shop],
    fallbackCurrency: cad,
    currencyOf: () => cad,
    id: 'e1' as EntryBuildContext['id'],
    now: 5000 as UtcMillis,
    stored: null,
    viewedBook: undefined,
    ...over,
  };
}
const fresh = () =>
  initialNewForm({
    today: '2026-12-12' as CivilDate,
    defaultAccountId: cash.id,
    bookId: HOME_BOOK_ID,
  });

describe('refund direction', () => {
  it('builds a refund Entry against its Category Kind', () => {
    const form = { ...fresh(), amountText: '5', categoryId: groceries.id, isRefund: true };
    const built = buildEntryFromForm(form, ctx(), {});
    expect(built.ok && built.value.direction).toBe('inflow');
  });
  it('reads a stored opposing Direction back as a refund in the Category mode', () => {
    const stored = testEntry({ categoryId: groceries.id, direction: 'inflow' });
    const form = formFromEntry(stored, cad, [groceries]);
    expect(form.mode).toBe('expense');
    expect(form.isRefund).toBe(true);
  });
  it('opens a zero-amount Entry against its Kind with the refund switch off', () => {
    const stored = testEntry({
      categoryId: groceries.id,
      direction: 'inflow',
      amount: 0 as MinorUnits,
    });
    const form = formFromEntry(stored, cad, [groceries]);
    expect(form.mode).toBe('expense');
    expect(form.isRefund).toBe(false);
  });
});

describe('Subcategory', () => {
  it('lists the Category Subcategories, hiding archived unless chosen', () => {
    const old = testCategory({ id: 'o' as CategoryId, parentId: groceries.id, isArchived: true });
    const all = [groceries, snacks, old];
    expect(subcategoryChoices(all, groceries.id, null)).toEqual([snacks]);
    expect(subcategoryChoices(all, groceries.id, old.id)).toContain(old);
    expect(subcategoryChoices(all, null, null)).toEqual([]);
  });
  it('resets when the Category changes, not when it stays', () => {
    const form = { ...fresh(), categoryId: groceries.id, subcategoryId: snacks.id };
    expect(
      withCategory(form, { categoryId: groceries.id, subcategoryId: null }).subcategoryId,
    ).toBe(snacks.id);
    expect(
      withCategory(form, { categoryId: salary.id, subcategoryId: null }).subcategoryId,
    ).toBeNull();
    expect(withMode(form, 'income', [groceries, salary]).subcategoryId).toBeNull();
  });
  it('is saved on the Entry', () => {
    const form = {
      ...fresh(),
      amountText: '5',
      categoryId: groceries.id,
      subcategoryId: snacks.id,
    };
    const built = buildEntryFromForm(form, ctx(), {});
    expect(built.ok && built.value.subcategoryId).toBe(snacks.id);
  });
});

describe('time', () => {
  it('Edit time fills the current time; Use original date restores date and time', () => {
    const stored = testEntry({ timeOfDay: 3600, occurredOn: '2026-12-01' as CivilDate });
    const edited = withEditTime(
      { ...fresh(), occurredOn: '2026-12-12' as CivilDate },
      14 * 60 + 30,
    );
    expect(edited.timeOfDay).toBe(52200);
    const back = withOriginalDate(edited, stored);
    expect(back.occurredOn).toBe('2026-12-01');
    expect(back.timeOfDay).toBe(3600);
  });
  it('is saved on the Entry', () => {
    const form = { ...fresh(), amountText: '5', categoryId: groceries.id, timeOfDay: 600 };
    const built = buildEntryFromForm(form, ctx(), {});
    expect(built.ok && built.value.timeOfDay).toBe(600);
  });
});

describe('Book', () => {
  it('a new Entry saves the Book of its form; an Account gives its default, else the viewed Book', () => {
    const form = { ...fresh(), amountText: '5', categoryId: groceries.id };
    const built = buildEntryFromForm(form, ctx({ viewedBook: shop }), {});
    expect(built.ok && built.value.bookId).toBe(HOME_BOOK_ID);
    expect(newEntryBook(cash, [shop], shop)).toBe(shop.id);
    const withDefault = { ...cash, defaultBookId: HOME_BOOK_ID };
    const next = withAccount(form, withDefault, {
      ...ctx({
        viewedBook: shop,
        accounts: [withDefault],
        books: [testBook({ id: HOME_BOOK_ID, name: 'Home', kind: 'personal' }), shop],
      }),
      copy: null,
    });
    expect(next.bookId).toBe(HOME_BOOK_ID);
  });
  it('a hand-picked Book survives an Account change and the build', () => {
    const picked = withBook({ ...fresh(), amountText: '5', categoryId: groceries.id }, shop.id);
    expect(
      withAccount(picked, cash, { ...ctx({ viewedBook: undefined }), copy: null }).bookId,
    ).toBe(shop.id);
    const built = buildEntryFromForm(picked, ctx(), {});
    expect(built.ok && built.value.bookId).toBe(shop.id);
  });
  it('an existing Entry keeps its Book when neither Account has a default Book', () => {
    const old: Account = { ...cash, id: 'old' as AccountId, name: 'Old' };
    const stored = testEntry({ bookId: shop.id, accountId: old.id });
    const form = formFromEntry(stored, cad, [groceries]);
    const context = ctx({ stored, viewedBook: undefined, accounts: [old, cash] });
    expect(withAccount(form, cash, { ...context, copy: null }).bookId).toBe(shop.id);
  });
});

describe('after Save & add another', () => {
  it('keeps mode, Account, date and Book; clears the rest', () => {
    const form = {
      ...withBook(fresh(), shop.id),
      mode: 'income' as const,
      amountText: '9',
      title: 't',
      timeOfDay: 60,
      categoryId: salary.id,
      subcategoryId: snacks.id,
      isRefund: true,
    };
    const next = afterSaveAndAddAnother(form);
    expect(next).toMatchObject({
      mode: 'income',
      accountId: cash.id,
      occurredOn: '2026-12-12',
      bookId: shop.id,
      bookPickedByHand: true,
      amountText: '',
      title: '',
      timeOfDay: null,
      categoryId: null,
      subcategoryId: null,
      isRefund: false,
    });
  });
});

describe('entrySavedText', () => {
  const home = testBook({ id: HOME_BOOK_ID, name: 'Home', kind: 'personal' });
  it('says Saved. in scope and names the Book otherwise', () => {
    expect(entrySavedText(shop.id, { kind: 'all' }, [home, shop])).toBe('Saved.');
    expect(entrySavedText(shop.id, { kind: 'one', bookId: HOME_BOOK_ID }, [home, shop])).toBe(
      'Saved in Shop',
    );
  });
});

describe('custom NumberMarks in entry form', () => {
  const euroMarks = { decimal: ',', thousands: '.' };

  it('hydrates and saves amount and equivalent using active NumberMarks', () => {
    const stored = testEntry({
      accountId: cash.id,
      categoryId: groceries.id,
      amount: 1250 as never,
      equivalentAmount: 980 as never,
      equivalentCurrency: 'USD' as never,
    });
    const hydrated = formFromEntry(stored, cad, [groceries], euroMarks);
    expect(hydrated.amountText).toBe('12,50');

    const rebuilt = buildEntryFromForm(
      hydrated,
      {
        ...ctx({ stored }),
        marks: euroMarks,
      },
      {},
    );
    expect(rebuilt.ok).toBe(true);
    if (rebuilt.ok) {
      expect(rebuilt.value.amount).toBe(1250);
    }
  });
});
