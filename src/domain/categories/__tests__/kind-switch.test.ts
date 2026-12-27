import { describe, expect, it } from 'vitest';
import {
  hasKindSwitchImpact,
  kindSwitchImpact,
  minorUnits,
  oppositeKind,
  type KindSwitchEntry,
} from '../..';
import { budget, budgetId, catId } from '../../budgets/__tests__/budget-fixtures';
import { category, standardEntry } from '../../__tests__/standard-entry-fixtures';

const zeroResult = minorUnits(0);
if (!zeroResult.ok) throw new Error('zero is a valid amount');
const zero = zeroResult.value;
const food = category('food');
const coffee = category('coffee', { parentId: food.id });
const pay = category('pay', { kind: 'income' });
const all = [food, coffee, pay];
const entry = (over: Partial<KindSwitchEntry>): KindSwitchEntry => ({
  ...standardEntry(),
  categoryId: food.id,
  subcategoryId: null,
  ...over,
});

describe('kindSwitchImpact', () => {
  it('counts outflows on an Expense as becoming Refunds and inflows as Refunds turning ordinary', () => {
    const impact = kindSwitchImpact(
      food,
      all,
      [
        entry({ direction: 'outflow' }),
        entry({ direction: 'outflow' }),
        entry({ direction: 'inflow' }),
      ],
      [],
      [],
    );
    expect(impact).toMatchObject({ to: 'income', becomeRefunds: 2, refundsBecomeOrdinary: 1 });
  });
  it('flips the direction for an Income Category', () => {
    const impact = kindSwitchImpact(
      pay,
      all,
      [
        entry({ categoryId: pay.id, direction: 'inflow' }),
        entry({ categoryId: pay.id, direction: 'outflow' }),
      ],
      [],
      [],
    );
    expect(impact).toMatchObject({ to: 'expense', becomeRefunds: 1, refundsBecomeOrdinary: 1 });
  });
  it('counts Subcategory Entries and the Subcategory count', () => {
    const impact = kindSwitchImpact(food, all, [entry({ subcategoryId: coffee.id })], [], []);
    expect(impact).toMatchObject({ becomeRefunds: 1, subcategories: 1 });
    const sub = kindSwitchImpact(coffee, all, [entry({ subcategoryId: coffee.id })], [], []);
    expect(sub).toMatchObject({ becomeRefunds: 1, subcategories: 0 });
  });
  it('skips other Categories, other Entry kinds and zero amounts', () => {
    const impact = kindSwitchImpact(
      food,
      all,
      [entry({ categoryId: pay.id }), entry({ kind: 'transfer' }), entry({ amount: zero })],
      [],
      [],
    );
    expect(impact).toEqual({
      to: 'income',
      becomeRefunds: 0,
      refundsBecomeOrdinary: 0,
      subcategories: 1,
      budgets: 0,
    });
  });
  it('reports no impact when nothing is affected', () => {
    expect(hasKindSwitchImpact(kindSwitchImpact(pay, all, [], [], []))).toBe(false);
    expect(hasKindSwitchImpact(kindSwitchImpact(food, all, [], [], []))).toBe(true);
    expect(hasKindSwitchImpact(kindSwitchImpact(coffee, all, [entry({})], [], []))).toBe(false);
  });
  it('counts live Budgets whose lists name the Category or a Subcategory, once each', () => {
    const budgets = [
      budget({ includedCategoryIds: [catId('food')] }),
      budget({ excludedCategoryIds: [catId('coffee')] }),
      budget({ includedCategoryIds: [catId('food'), catId('coffee')] }),
      budget({ includedCategoryIds: [catId('pay')] }),
      budget({}),
    ];
    expect(kindSwitchImpact(food, all, [], budgets, []).budgets).toBe(3);
    expect(kindSwitchImpact(coffee, all, [], budgets, []).budgets).toBe(2);
    expect(kindSwitchImpact(pay, all, [], budgets, []).budgets).toBe(1);
  });
  it('counts a Budget whose live limit names the Category or a Subcategory, once with its lists', () => {
    const open = budget({ id: budgetId('open') });
    const listed = budget({ id: budgetId('listed'), includedCategoryIds: [catId('food')] });
    const other = budget({ id: budgetId('other') });
    const limit = (budgetId_: string, category: string) => ({
      budgetId: budgetId(budgetId_),
      categoryId: catId(category),
      limitAmount: null,
      limitShare: 1000,
    });
    const limits = [limit('open', 'coffee'), limit('listed', 'food'), limit('other', 'pay')];
    const budgets = [open, listed, other];
    expect(kindSwitchImpact(food, all, [], budgets, limits).budgets).toBe(2);
    expect(kindSwitchImpact(pay, all, [], budgets, limits).budgets).toBe(1);
  });
  it('ignores a limit whose Budget is not live', () => {
    const gone = {
      budgetId: budgetId('gone'),
      categoryId: food.id,
      limitAmount: null,
      limitShare: 1,
    };
    expect(kindSwitchImpact(food, all, [], [budget({})], [gone]).budgets).toBe(0);
  });
  it('does not make Budgets alone an impact (the dialog only shows when it already applies)', () => {
    const impact = kindSwitchImpact(pay, all, [], [budget({ includedCategoryIds: [pay.id] })], []);
    expect(impact.budgets).toBe(1);
    expect(hasKindSwitchImpact(impact)).toBe(false);
  });
  it('knows the opposite Kind', () => {
    expect(oppositeKind('expense')).toBe('income');
    expect(oppositeKind('income')).toBe('expense');
  });
});
