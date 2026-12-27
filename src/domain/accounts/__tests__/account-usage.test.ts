import { describe, expect, it } from 'vitest';
import {
  USAGE_CHECKS,
  cantDeleteMessage,
  isCurrencyLocked,
  onlyDeletedEntriesMessage,
  usageTotal,
} from '../..';

describe('account usage', () => {
  it('lists entries, budgets, loans, deleted entries, then deleted items (03 §2.4.4)', () => {
    expect(USAGE_CHECKS).toEqual([
      { check: 'entries', singular: 'entry', plural: 'entries' },
      { check: 'budgets', singular: 'budget', plural: 'budgets' },
      { check: 'loans', singular: 'loan', plural: 'loans' },
      {
        check: 'deletedEntries',
        singular: 'deleted entry in Recently Deleted',
        plural: 'deleted entries in Recently Deleted',
      },
      {
        check: 'deletedItems',
        singular: 'deleted item in Recently Deleted',
        plural: 'deleted items in Recently Deleted',
      },
    ]);
  });
  it('locks the currency while only a Budget or a deleted Budget uses the Account', () => {
    expect(isCurrencyLocked({ budgets: 1 })).toBe(true);
    expect(isCurrencyLocked({ deletedItems: 1 })).toBe(true);
    expect(usageTotal({ entries: 1, budgets: 2, deletedEntries: 3, deletedItems: 4 })).toBe(10);
    expect(cantDeleteMessage({ entries: 3, budgets: 1 }).text).toBe(
      '3 entries and 1 budget use it.',
    );
    expect(cantDeleteMessage({ budgets: 1, deletedItems: 2 }).text).toBe(
      '1 budget and 2 deleted items in Recently Deleted use it.',
    );
  });
  it('locks the currency and refuses delete while a Loan uses the Account', () => {
    expect(isCurrencyLocked({ loans: 1 })).toBe(true);
    expect(usageTotal({ loans: 2 })).toBe(2);
    expect(cantDeleteMessage({ loans: 1 }).text).toBe('1 loan uses it.');
    expect(cantDeleteMessage({ entries: 3, budgets: 1, loans: 2 }).text).toBe(
      '3 entries, 1 budget and 2 loans use it.',
    );
  });
  it('totals and locks the currency including deletedEntries', () => {
    expect(usageTotal({})).toBe(0);
    expect(isCurrencyLocked({})).toBe(false);
    expect(usageTotal({ entries: 3 })).toBe(3);
    expect(usageTotal({ entries: 2, deletedEntries: 4 })).toBe(6);
    expect(isCurrencyLocked({ entries: 1 })).toBe(true);
    expect(isCurrencyLocked({ deletedEntries: 1 })).toBe(true);
    expect(isCurrencyLocked({ entries: 0, deletedEntries: 0 })).toBe(false);
  });
  it('words the message in singular and plural', () => {
    expect(cantDeleteMessage({ entries: 1 }).text).toBe('1 entry uses it.');
    expect(cantDeleteMessage({ entries: 3 }).text).toBe('3 entries use it.');
    expect(cantDeleteMessage({ deletedEntries: 1 }).text).toBe(
      '1 deleted entry in Recently Deleted uses it.',
    );
    expect(cantDeleteMessage({ entries: 2, deletedEntries: 3 }).text).toBe(
      '2 entries and 3 deleted entries in Recently Deleted use it.',
    );
    expect(cantDeleteMessage({}).text).toBe('');
    expect(cantDeleteMessage({ entries: 0, deletedEntries: 0 }).text).toBe('');
  });
  it('builds the only-deleted-entries message and transfer warning note', () => {
    const note =
      'Deleting them for good also removes any deleted transfer with another account, from both accounts.';
    expect(onlyDeletedEntriesMessage(1)).toEqual({
      text: '1 deleted entry is waiting in Recently Deleted.',
      note,
    });
    expect(onlyDeletedEntriesMessage(3)).toEqual({
      text: '3 deleted entries are waiting in Recently Deleted.',
      note,
    });
  });
});
