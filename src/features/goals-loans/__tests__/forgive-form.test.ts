import { type Category, type CategoryId, type Loan } from '@/domain';
import { testLoan } from '@/db/testing/loan-fixture';
import { describe, expect, it } from 'vitest';

import { countedCategory, forgiveView, newForgiveForm } from '../model/forgive-form';
import { forgiveRefusedText } from '../model/loan-action-refused';

const category = (id: string, kind: 'income' | 'expense', parentId: string | null = null) =>
  ({
    id: id as CategoryId,
    name: id,
    kind,
    parentId: parentId as CategoryId | null,
    isArchived: false,
    sortOrder: 0,
  }) as unknown as Category;

const ctx = (loan: Loan, categories: readonly Category[], settled = false) => ({
  loan,
  settled,
  categories,
  amountText: '$1,000.00',
});

describe('forgiveView', () => {
  it('words the hint by direction and counts Borrowed as income, Lent as expense', () => {
    const borrowed = forgiveView(newForgiveForm(), ctx(testLoan({ direction: 'borrowed' }), []));
    const lent = forgiveView(newForgiveForm(), ctx(testLoan({ direction: 'lent' }), []));
    expect(borrowed.hint).toBe('They let you off $1,000.00.');
    expect(borrowed.kind).toBe('income');
    expect(borrowed.countLabel).toBe('Count as income');
    expect(lent.hint).toBe('You let them off $1,000.00.');
    expect(lent.kind).toBe('expense');
    expect(lent.countLabel).toBe('Count as expense');
  });

  it('needs no Category until counting, then needs a pick of that kind', () => {
    const loan = testLoan({ direction: 'borrowed' });
    const cats = [category('salary', 'income'), category('food', 'expense')];
    const off = forgiveView(newForgiveForm(), ctx(loan, cats));
    expect(off.canSubmit).toBe(true);
    const unpicked = forgiveView({ counting: 'count', categoryId: null }, ctx(loan, cats));
    expect(unpicked.canSubmit).toBe(false);
    expect(unpicked.kind).toBe('income');
    expect(unpicked.categoryId).toBeNull();
    expect(unpicked.noCategory).toBeNull();
    const wrongKind = forgiveView(
      { counting: 'count', categoryId: 'food' as CategoryId },
      ctx(loan, cats),
    );
    expect(wrongKind.canSubmit).toBe(false);
    const picked = forgiveView(
      { counting: 'count', categoryId: 'salary' as CategoryId },
      ctx(loan, cats),
    );
    expect(picked.canSubmit).toBe(true);
    expect(countedCategory({ counting: 'count', categoryId: 'salary' as CategoryId }, picked)).toBe(
      'salary',
    );
    expect(
      countedCategory({ counting: 'none', categoryId: 'salary' as CategoryId }, picked),
    ).toBeNull();
  });

  it('says to add a Category when counting and none of that kind exists', () => {
    const form = { counting: 'count', categoryId: null } as const;
    const income = forgiveView(form, ctx(testLoan({ direction: 'borrowed' }), []));
    const expense = forgiveView(form, ctx(testLoan({ direction: 'lent' }), []));
    expect(income.noCategory).toBe('Add an Income category first');
    expect(expense.noCategory).toBe('Add an Expense category first');
    expect(income.canSubmit).toBe(false);
  });

  it('cannot submit a settled loan', () => {
    expect(forgiveView(newForgiveForm(), ctx(testLoan(), [], true)).canSubmit).toBe(false);
  });
});

describe('forgiveRefusedText', () => {
  it('maps a gone and a settled loan, and every other reason to nothing was changed', () => {
    expect(forgiveRefusedText('gone')).toBe('Nothing was forgiven. This loan was deleted.');
    expect(forgiveRefusedText('settled')).toBe('This loan is already settled.');
    for (const reason of ['archived', 'too-large', 'amount'] as const)
      expect(forgiveRefusedText(reason)).toBe("Couldn't record it. Nothing was changed.");
  });
});
