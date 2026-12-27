// @vitest-environment node
import { type Entry, validateTaxSettlement } from '@/domain';
import { describe, expect, it } from 'vitest';

import { testAccount } from '../testing/account-fixture';
import { testBook } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';

const CASH = testEntry().accountId as NonNullable<Entry['accountId']>;
const CTX = { accounts: [testAccount({ id: CASH })], books: [], stored: null };

const settlement = (over: Partial<Entry> = {}): Entry =>
  testEntry({ kind: 'tax-settlement', categoryId: null, ...over });

const problems = (over: Partial<Entry>) => {
  const checked = validateTaxSettlement(settlement(over), CTX);
  return checked.ok ? [] : checked.error;
};

describe('a tax payment or refund (#706)', () => {
  it.each(['outflow', 'inflow'] as const)('takes a Posted %s on an Account', (direction) => {
    expect(problems({ direction })).toEqual([]);
  });

  it('takes any currency, as long as the Account has it', () => {
    const yen = 'JPY' as Entry['currency'];
    const entry = settlement({ currency: yen });
    const onYen = { ...CTX, accounts: [testAccount({ id: CASH, currency: yen })] };
    expect(validateTaxSettlement(entry, onYen).ok).toBe(true);
    expect(problems({ currency: yen })).toEqual(['account-currency-differs']);
  });

  it.each(['CAD', 'JPY'])('refuses an amount of 0 in %s, new or edited', (code) => {
    const currency = code as Entry['currency'];
    const accounts = [testAccount({ id: CASH, currency })];
    const nothing = settlement({ currency, amount: 0 as Entry['amount'] });
    const smallest = settlement({ currency, amount: 1 as Entry['amount'] });
    for (const stored of [null, smallest]) {
      const ctx = { accounts, books: [], stored };
      expect(validateTaxSettlement(nothing, ctx)).toEqual({
        ok: false,
        error: ['amount-not-positive'],
      });
      expect(validateTaxSettlement(smallest, ctx).ok).toBe(true);
    }
  });

  it('keeps a closed Account and an archived Book on an edit, and refuses them on a new one', () => {
    const entry = settlement();
    const ctx = {
      accounts: [testAccount({ id: CASH, isClosed: true })],
      books: [testBook({ id: entry.bookId, isArchived: true })],
    };
    expect(validateTaxSettlement(entry, { ...ctx, stored: entry }).ok).toBe(true);
    expect(validateTaxSettlement(entry, { ...ctx, stored: null })).toEqual({
      ok: false,
      error: ['account-closed', 'book-archived'],
    });
  });

  it.each([
    [{ accountId: null }, 'account-required'],
    [{ amount: -1 }, 'amount-invalid'],
    [{ equivalentAmount: 100 }, 'equivalent-incomplete'],
    [{ kind: 'standard' }, 'kind-differs'],
    [{ status: 'scheduled' }, 'status-not-posted'],
    [{ status: 'skipped' }, 'status-not-posted'],
    [{ categoryId: 'cat-groceries' }, 'category-not-allowed'],
    [{ subcategoryId: 'cat-sub' }, 'category-not-allowed'],
    [{ taxAmount: 100 }, 'tax-not-allowed'],
    [{ taxIsManual: true }, 'tax-not-allowed'],
    [{ goalId: 'goal-1' }, 'goal-not-allowed'],
    [{ manualBudgetId: 'budget-1' }, 'budget-not-allowed'],
    [{ excludedBudgetIds: ['budget-1'] }, 'budget-not-allowed'],
    [{ loanId: 'loan-1' }, 'loan-not-allowed'],
    [{ transferGroup: 'tg' }, 'transfer-not-allowed'],
    [{ scheduleKind: 'repeating' }, 'repeat-not-allowed'],
    [{ dueOn: '2026-12-31' }, 'repeat-not-allowed'],
    [{ seriesId: 'series-1' }, 'repeat-not-allowed'],
    [{ nextOccurrenceCreated: true }, 'repeat-not-allowed'],
  ])('refuses %o', (over, problem) => {
    expect(problems(over as Partial<Entry>)).toEqual([problem]);
  });
});
