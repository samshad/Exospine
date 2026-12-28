import { describe, expect, it } from 'vitest';
import { newStandardEntry, parseEntryId, toCountableEntry, utcMillis, minorUnits } from '../..';
import { account, category, EUR, standardEntry } from '../../__tests__/standard-entry-fixtures';

const food = category('food').id;

describe('parseEntryId', () => {
  it.each(['e1', 'A-b_9', 'x'.repeat(64)])('accepts %s', (text) => {
    expect(parseEntryId(text)).toEqual({ ok: true, value: text });
  });
  it.each(['', 'a b', 'x'.repeat(65), 'ä'])('rejects %j', (text) => {
    expect(parseEntryId(text)).toEqual({ ok: false, error: 'invalid-id' });
  });
});

describe('newStandardEntry', () => {
  it('takes the Account currency, is posted and standard, with every optional field empty', () => {
    const e = standardEntry();
    const { id, direction, amount, occurredOn, title, note, bookId, createdAt } = e;
    const fromEur = newStandardEntry({
      id,
      direction,
      amount,
      occurredOn,
      title,
      note,
      bookId,
      account: account({ currency: EUR }),
      categoryId: food,
      now: createdAt,
    });
    expect(fromEur.currency).toBe(EUR);
    expect(e).toMatchObject({
      kind: 'standard',
      status: 'posted',
      currency: account().currency,
      accountId: account().id,
      subcategoryId: null,
      timeOfDay: null,
      taxRateId: null,
      taxLabel: null,
      taxRate: null,
      taxAmount: null,
      taxIsManual: false,
      equivalentAmount: null,
      equivalentCurrency: null,
      transferGroup: null,
      loanId: null,
      goalId: null,
      manualBudgetId: null,
      excludedBudgetIds: [],
      scheduleKind: null,
      dueOn: null,
      repeatEvery: null,
      repeatUnit: null,
      repeatEndOn: null,
      nextOccurrenceCreated: false,
      seriesId: null,
      seriesOn: null,
      seriesDay: null,
      createdAt: utcMillis(1_000),
      updatedAt: utcMillis(1_000),
    });
  });
});

describe('toCountableEntry', () => {
  it('carries the totals facts and uses the tax amount as tax', () => {
    const tax = minorUnits(150);
    if (!tax.ok) throw new Error('fixture');
    const c = toCountableEntry(standardEntry({ taxAmount: tax.value }), 'expense');
    expect(c).toEqual({
      amount: 1250,
      loanInterestAmount: null,
      currency: account().currency,
      direction: 'outflow',
      status: 'posted',
      kind: 'standard',
      categoryKind: 'expense',
      tax: 150,
    });
    expect(toCountableEntry(standardEntry(), null)).toMatchObject({
      categoryKind: null,
      tax: null,
    });
  });

  it.each(['transfer', 'balance-correction', 'loan-payment', 'loan-forgiveness'] as const)(
    'gives no tax for a %s row, whatever is stored',
    (kind) => {
      const tax = minorUnits(150);
      if (!tax.ok) throw new Error('fixture');
      const stored = standardEntry({ kind, taxAmount: tax.value });
      expect(toCountableEntry(stored, 'expense').tax).toBeNull();
    },
  );
});
