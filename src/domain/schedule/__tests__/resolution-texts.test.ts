import { describe, expect, it } from 'vitest';
import {
  alreadySettledText,
  payFailedText,
  payVerb,
  refusedText,
  resolvedText,
  undoRefusedText,
  BLOCK_MARKER_TEXT,
  BLOCK_REASON_TEXT,
} from '../..';

describe('resolution texts', () => {
  it('words each resolution by action and direction', () => {
    expect(resolvedText('pay', 'outflow')).toBe('Marked paid.');
    expect(resolvedText('pay', 'inflow')).toBe('Marked received.');
    expect(resolvedText('skip', 'outflow')).toBe('Skipped.');
  });

  it('words a failed payment by count and direction', () => {
    expect(payFailedText(1, 'outflow')).toBe("Couldn't mark it paid. Nothing was changed.");
    expect(payFailedText(1, 'inflow')).toBe("Couldn't mark it received. Nothing was changed.");
    expect(payFailedText(2, 'inflow')).toBe("Couldn't mark them paid. Nothing was changed.");
  });

  it('receives only a single inflow', () => {
    expect(payVerb(1, 'inflow')).toBe('receive');
    expect(payVerb(1, 'outflow')).toBe('mark-paid');
    expect(payVerb(2, 'inflow')).toBe('mark-paid');
  });

  it('words each refusal with its reason', () => {
    expect(refusedText('pay', 'book-archived')).toBe("Couldn't pay. Its book is archived.");
    expect(refusedText('skip', 'category-archived')).toBe(
      "Couldn't skip. Its category is archived.",
    );
    expect(refusedText('pay', 'subcategory-archived')).toBe(
      "Couldn't pay. Its subcategory is archived.",
    );
    expect(BLOCK_REASON_TEXT['book-archived']).toBe('Its book is archived.');
  });

  it('words the row markers, already-settled and undo refusals', () => {
    expect(BLOCK_MARKER_TEXT).toEqual({
      'book-archived': 'Archived book',
      'category-archived': 'Archived category',
      'subcategory-archived': 'Archived subcategory',
      'balance-correction': "Can't be paid",
      'loan-row': "Can't be paid",
      'tax-payment': "Can't be paid",
    });
    expect(refusedText('skip', 'balance-correction')).toBe(
      "Couldn't skip. A balance correction can't be scheduled.",
    );
    expect(alreadySettledText('posted')).toBe('Already paid.');
    expect(alreadySettledText('skipped')).toBe('Already skipped.');
    expect(undoRefusedText('changed')).toBe("Couldn't undo. It changed since.");
    expect(undoRefusedText('account-closed')).toBe("Couldn't undo. Its account is closed.");
    expect(undoRefusedText('next-has-links')).toBe(
      "Couldn't undo. The next one has attachments or needs attention.",
    );
  });
});
