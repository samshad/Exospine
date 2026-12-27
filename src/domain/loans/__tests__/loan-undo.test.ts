import { describe, expect, it } from 'vitest';
import { checkLoanUndo, loanUndoOf, loanUndoRefusedText, utcMillis } from '../..';
import { entryId, loanEntry } from './loan-fixtures';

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
