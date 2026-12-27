import { describe, expect, it } from 'vitest';
import {
  copyToAccount,
  duplicateEntry,
  HOME_BOOK_ID,
  parseEntryId,
  planBulk,
  skipLine,
  utcMillis,
  type BulkContext,
  type Entry,
  type EntryKind,
} from '../..';
import { account, category, day, standardEntry } from '../../__tests__/standard-entry-fixtures';
import { must } from './transfer-fixtures';

const kinds: EntryKind[] = ['loan-principal', 'loan-payment', 'loan-forgiveness'];
const open = account();
const loanRow = (kind: EntryKind, id = 'l1'): Entry =>
  standardEntry({ id: must(parseEntryId(id)), kind, loanId: 'ln', categoryId: null });
const ctx: BulkContext = {
  accounts: [open],
  categories: [category('food', { kind: 'expense' })],
  pickedKind: null,
};
const now = utcMillis(9_000);

describe('Loan rows in Entries-list actions (plan §3 rule 13)', () => {
  it.each(kinds)('Duplicate and Copy refuse a %s row', (kind) => {
    const entry = loanRow(kind);
    const duplicate = duplicateEntry(entry, {
      newId: entry.id,
      today: day('2026-12-12'),
      now,
      accounts: [open],
      books: [],
      viewedBook: undefined,
    });
    expect(duplicate).toEqual({ ok: false, error: 'not-allowed' });
    const books = [{ id: HOME_BOOK_ID }] as never;
    const copy = copyToAccount(entry, account({ id: 'b' as never }), {
      newId: entry.id,
      books,
      viewedBook: undefined,
      now,
    });
    expect(copy).toEqual({ ok: false, error: 'not-allowed' });
  });

  it.each(['category', 'account', 'book', 'copy'] as const)(
    'bulk %s skips loan rows and counts them',
    (action) => {
      const rows = [standardEntry(), loanRow('loan-payment', 'a'), loanRow('loan-principal', 'b')];
      const plan = planBulk(action, rows, ctx);
      expect(plan.eligible.map((row) => row.kind)).not.toContain('loan-payment');
      expect(plan.eligible.map((row) => row.kind)).not.toContain('loan-principal');
      expect(plan.skipped).toContainEqual({ reason: 'loan', count: 2 });
    },
  );

  it('bulk delete still reaches loan rows', () => {
    const plan = planBulk('delete', [loanRow('loan-payment')], ctx);
    expect(plan.eligible).toHaveLength(1);
    expect(plan.skipped).toEqual([]);
  });

  it('says how many were skipped', () => {
    expect(skipLine({ reason: 'loan', count: 1 })).toBe('1 loan entry skipped.');
    expect(skipLine({ reason: 'loan', count: 3 })).toBe('3 loan entries skipped.');
  });
});
