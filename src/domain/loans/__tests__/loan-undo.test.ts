import { describe, expect, it } from 'vitest';
import { checkLoanUndo, loanUndoOf, loanUndoRefusedText, undoWithinPlan, utcMillis } from '../..';
import { principal } from './loan-fault-fixtures';
import { entryId, loan, loanEntry, m } from './loan-fixtures';

const created = loanEntry({ id: entryId('pay'), updatedAt: utcMillis(5000) });
const trimmed = loanEntry({ id: entryId('i2'), status: 'scheduled', updatedAt: utcMillis(100) });
const dropped = loanEntry({ id: entryId('i3'), status: 'scheduled', updatedAt: utcMillis(100) });
const undo = loanUndoOf(
  { created: [created], changedBefore: [trimmed], removed: [dropped] },
  utcMillis(5000),
);
const stored = {
  pay: { id: created.id, updatedAt: created.updatedAt },
  i2: { id: trimmed.id, updatedAt: utcMillis(5000) },
};

describe('loanUndoOf', () => {
  it('records the stamp each write gives and the rows as they were', () => {
    expect(undo.changed).toEqual([{ id: 'i2', updatedAt: 5000 }]);
    expect(undo.before.map((row) => row.id)).toEqual(['i2', 'i3']);
    const late = loanUndoOf(
      { created: [], changedBefore: [loanEntry({ updatedAt: utcMillis(9000) })], removed: [] },
      utcMillis(5000),
    );
    expect(late.changed[0]?.updatedAt).toBe(9001);
  });
});

describe('checkLoanUndo (stories 88, 89)', () => {
  it('allows an Undo when every row is as the action left it', () => {
    expect(checkLoanUndo(undo, [stored.pay, stored.i2, null])).toBeNull();
  });

  it('refuses an Undo that was already done', () => {
    expect(checkLoanUndo(undo, [null, null, null])).toBe('already-undone');
  });

  it('refuses when a row changed since: a stamp moved, a row is missing, a removed row is back', () => {
    expect(
      checkLoanUndo(undo, [{ ...stored.pay, updatedAt: utcMillis(6000) }, stored.i2, null]),
    ).toBe('changed');
    expect(checkLoanUndo(undo, [stored.pay, null, null])).toBe('changed');
    expect(checkLoanUndo(undo, [stored.pay, stored.i2, dropped])).toBe('changed');
    expect(checkLoanUndo(undo, [stored.pay])).toBe('changed');
  });

  it('has a refusal text for each reason', () => {
    expect(loanUndoRefusedText('already-undone')).toBe("Couldn't undo. It was already undone.");
    expect(loanUndoRefusedText('changed')).toBe("Couldn't undo. A row changed since.");
  });
});

describe('undoWithinPlan with interest (story 87, #797)', () => {
  const of = loan({
    interestCategoryId: 'interest' as never,
    installmentPaymentAmount: m(88000),
  });
  const row = (id: string, createdAt: number, interest: number | null, over = {}) =>
    loanEntry({
      id: entryId(id),
      status: 'scheduled',
      amount: m(88000),
      loanInterestAmount: interest === null ? null : m(interest),
      categoryId: 'interest' as never,
      subcategoryId: 'late' as never,
      createdAt: utcMillis(createdAt),
      ...over,
    });
  /** What the action left of the row: less money, no interest, no Category. */
  const lowered = () =>
    row('i1', 2, null, { amount: m(10000), categoryId: null, subcategoryId: null });
  const old = row('i1', 2, 4667);
  const record = loanUndoOf({ created: [], changedBefore: [old], removed: [] }, utcMillis(5000));
  const lent = (amount: number) => principal({ amount: m(amount) });

  it('puts back the interest, its Category and Subcategory when the row fits', () => {
    const { back, trims } = undoWithinPlan(of, [lent(100000), lowered()], record);
    expect(back.before).toEqual([old]);
    expect(trims).toEqual([]);
  });

  it('counts the Loan part of what it puts back, not the amount', () => {
    // 833.33 of Loan part fits 833.33 left; the amount of 880.00 would not.
    expect(undoWithinPlan(of, [lent(83333), lowered()], record).back.before).toEqual([old]);
  });

  it('trims amount and Loan part alike, and keeps the interest and the Category', () => {
    const { back } = undoWithinPlan(of, [lent(50000), lowered()], record);
    expect(back.before).toEqual([{ ...old, amount: 54667 }]);
  });

  it('drops the Subcategory when the trimmed row gets another Category', () => {
    const moved = { ...of, interestCategoryId: 'fees' as never };
    expect(undoWithinPlan(moved, [lent(50000), lowered()], record).back.before).toEqual([
      { ...old, amount: 54667, categoryId: 'fees', subcategoryId: null },
    ]);
  });

  it('gives way from the later written of two Installments', () => {
    const other = row('i0', 1, null, { amount: m(20000) });
    const { back, trims } = undoWithinPlan(of, [lent(70000), lowered(), other], record);
    expect(back.before).toEqual([{ ...old, amount: 54667 }]);
    expect(trims).toEqual([]);
  });
});
