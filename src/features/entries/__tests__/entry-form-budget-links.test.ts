import { currencyRegistry } from '@/components/domain';
import { testCategory } from '@/db/testing';
import { testBudget } from '@/db/testing/budget-fixture';
import {
  type Account,
  type AccountId,
  type BudgetId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type CurrencyInfo,
  HOME_BOOK_ID,
  type UtcMillis,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { buildEntryFromForm, type EntryBuildContext, initialNewForm } from '../model/entry-form';
import { problemMessage } from '../model/entry-messages';

const found = currencyRegistry.find('CAD' as CurrencyCode);
if (!found.ok) throw new Error('CAD missing');
const cad: CurrencyInfo = found.value;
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

const ctx = (over: Partial<EntryBuildContext> = {}): EntryBuildContext => ({
  accounts: [cash],
  categories: [groceries],
  books: [],
  fallbackCurrency: cad,
  currencyOf: () => cad,
  id: 'e1' as EntryBuildContext['id'],
  now: 5000 as UtcMillis,
  stored: null,
  viewedBook: undefined,
  ...over,
});
const form = {
  ...initialNewForm({
    today: '2026-12-12' as CivilDate,
    defaultAccountId: cash.id,
    bookId: HOME_BOOK_ID,
  }),
  amountText: '5',
  categoryId: groceries.id,
};

describe('Budget link problems', () => {
  it('refuses a link to a Budget that no longer exists, with text', () => {
    const built = buildEntryFromForm(form, ctx({ budgets: [] }), { manualBudgetId: 'gone' });
    expect(!built.ok && built.error.budget).toBe(
      'This budget no longer exists. Remove the link to save.',
    );
  });

  it('refuses a link to a Budget in another currency, with text', () => {
    const usd = testBudget({
      id: 'b-usd' as BudgetId,
      kind: 'manual',
      currency: 'USD' as CurrencyCode,
    });
    const built = buildEntryFromForm(form, ctx({ budgets: [usd] }), { manualBudgetId: usd.id });
    expect(!built.ok && built.error.budget).toBe(
      'This budget uses another currency. Remove the link to save.',
    );
  });

  it('says why an Entry skipping too many Budgets does not save', () => {
    expect(problemMessage('excluded-budgets-too-many')).toEqual({
      field: 'budget',
      text: 'An entry can skip at most 100 budgets.',
    });
  });

  it('saves with a fitting link', () => {
    const ok = testBudget({ id: 'b-ok' as BudgetId, kind: 'manual' });
    const built = buildEntryFromForm(form, ctx({ budgets: [ok] }), { manualBudgetId: ok.id });
    expect(built.ok).toBe(true);
  });
});
