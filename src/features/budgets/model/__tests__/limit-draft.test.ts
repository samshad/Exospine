import {
  DEFAULT_MARKS,
  type BudgetId,
  type BudgetLimit,
  type CategoryId,
  type CurrencyCode,
  type CurrencyInfo,
  type MinorUnits,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { limitDraft } from '../category-limits-rows';

const COMMA = { decimal: ',', thousands: '.' };
const currency = (code: string, exponent: number): CurrencyInfo => ({
  code: code as CurrencyCode,
  name: code,
  exponent,
  isCustom: false,
});
const USD = currency('USD', 2);
const JPY = currency('JPY', 0);

const limit = (over: Partial<BudgetLimit>): BudgetLimit => ({
  budgetId: 'budget-1' as BudgetId,
  categoryId: 'cat-1' as CategoryId,
  limitAmount: null,
  limitShare: null,
  ...over,
});
const amount = limit({ limitAmount: 1250 as MinorUnits });

describe('limitDraft', () => {
  it('is empty with no limit', () => {
    expect(limitDraft(undefined, 'fixed', USD, DEFAULT_MARKS)).toBe('');
    expect(limitDraft(undefined, 'percentage', USD, DEFAULT_MARKS)).toBe('');
  });

  it("writes an amount with the currency's decimals", () => {
    expect(limitDraft(amount, 'fixed', USD, DEFAULT_MARKS)).toBe('12.50');
    expect(limitDraft(amount, 'fixed', JPY, DEFAULT_MARKS)).toBe('1250');
  });

  it('writes a share as a number with no percent sign', () => {
    expect(limitDraft(limit({ limitShare: 2500 }), 'percentage', USD, DEFAULT_MARKS)).toBe('25');
    expect(limitDraft(limit({ limitShare: 3333 }), 'percentage', USD, DEFAULT_MARKS)).toBe('33.33');
  });

  it('writes the decimal comma of the marks', () => {
    expect(limitDraft(amount, 'fixed', USD, COMMA)).toBe('12,50');
    expect(limitDraft(limit({ limitShare: 3333 }), 'percentage', USD, COMMA)).toBe('33,33');
  });
});
