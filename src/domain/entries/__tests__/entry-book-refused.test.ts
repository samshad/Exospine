import { describe, expect, it } from 'vitest';
import {
  type BookId,
  editTransfer,
  newTransfer,
  standardToTransfer,
  validateLoanRow,
  validateStandardEntry,
} from '../..';
import { account, category, standardEntry } from '../../__tests__/standard-entry-fixtures';
import { loanEntry } from '../../loans/__tests__/loan-fixtures';
import { loanRowWithoutLoan } from '../../recently-deleted/restore-loan';
import { acc, biz, input, must } from './transfer-fixtures';

const old = biz('old', { isArchived: true });
const older = biz('older', { isArchived: true });
const books = [biz('shop'), old, older];
const problemsOf = (result: { ok: true } | { ok: false; error: unknown }) =>
  result.ok ? [] : result.error;

describe('an Entry in an archived Book (02 §4.4 rule 3)', () => {
  const ctx = { accounts: [account()], categories: [category('food')], books };
  const inOld = standardEntry({ bookId: old.id });

  it('is refused when new, or when moved there', () => {
    const refused = ['book-archived'];
    expect(problemsOf(validateStandardEntry(inOld, { ...ctx, stored: null }))).toEqual(refused);
    expect(problemsOf(validateStandardEntry(inOld, { ...ctx, stored: standardEntry() }))).toEqual(
      refused,
    );
  });

  it('is kept when it is already there', () => {
    expect(problemsOf(validateStandardEntry(inOld, { ...ctx, stored: inOld }))).toEqual([]);
  });

  it('holds for a Loan row too', () => {
    const row = loanEntry({ bookId: old.id });
    const loanCtx = { ...ctx, loanStartMode: 'account' as const };
    expect(problemsOf(validateLoanRow(row, { ...loanCtx, stored: null }))).toEqual([
      'book-archived',
    ]);
    expect(problemsOf(validateLoanRow(row, { ...loanCtx, stored: row }))).toEqual([]);
  });

  it('comes back without its Loan', () => {
    const row = standardEntry({ bookId: old.id, kind: 'loan-payment' });
    expect(loanRowWithoutLoan(row, ctx)).toMatchObject({ kind: 'standard', bookId: old.id });
  });
});

describe('a Transfer with a half in an archived Book', () => {
  const chosen = (from?: BookId, to?: BookId) =>
    input({
      books,
      ...(from === undefined ? {} : { fromBookId: from }),
      ...(to === undefined ? {} : { toBookId: to }),
    });

  it('is refused when new, naming each half', () => {
    expect(problemsOf(newTransfer(chosen(old.id)))).toEqual(['from-book-archived']);
    expect(problemsOf(newTransfer(chosen(undefined, old.id)))).toEqual(['to-book-archived']);
    expect(problemsOf(newTransfer(chosen(old.id, older.id)))).toEqual([
      'from-book-archived',
      'to-book-archived',
    ]);
  });

  it('can be edited when the half is already there, but takes no other archived Book', () => {
    const [out, into] = must(newTransfer(input()));
    const halves = [{ ...out, bookId: old.id }, into] as const;
    expect(must(editTransfer(halves, chosen()))[0].bookId).toBe(old.id);
    expect(problemsOf(editTransfer(halves, chosen(older.id)))).toEqual(['from-book-archived']);
    // The Book of one half does not excuse the other.
    expect(problemsOf(editTransfer(halves, chosen(undefined, old.id)))).toEqual([
      'to-book-archived',
    ]);
  });

  it.each([
    ['outflow', 'from', 'to'],
    ['inflow', 'to', 'from'],
  ] as const)('made of an %s Entry keeps only the Book of that Entry', (direction, own, other) => {
    const from = acc('chequing');
    const to = acc('savings');
    const entry = standardEntry({
      direction,
      accountId: own === 'from' ? from.id : to.id,
      bookId: old.id,
    });
    const convert = (kept: BookId, made?: BookId) =>
      standardToTransfer(entry, own === 'from' ? chosen(kept, made) : chosen(made, kept));
    expect(problemsOf(convert(old.id))).toEqual([]);
    expect(problemsOf(convert(older.id))).toEqual([`${own}-book-archived`]);
    expect(problemsOf(convert(old.id, old.id))).toEqual([`${other}-book-archived`]);
  });
});
