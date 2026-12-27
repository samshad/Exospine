import type { UsageCounts } from '@/domain';
import { describe, expect, it } from 'vitest';

import { buildCantDeleteCopy } from '../model/cant-delete';

describe('buildCantDeleteCopy', () => {
  it('formats title and usage counts for live entries', () => {
    const usage: UsageCounts = { entries: 3, deletedEntries: 0 };
    expect(buildCantDeleteCopy('Travel', usage)).toEqual({
      title: 'Can\'t delete "Travel"',
      message: '3 entries use it.',
      note: null,
      onlyDeleted: false,
      hasLiveEntries: true,
    });
  });

  it('uses "Recently Deleted" when both live and deleted entries exist', () => {
    const usage: UsageCounts = { entries: 2, deletedEntries: 1 };
    expect(buildCantDeleteCopy('Travel', usage)).toEqual({
      title: 'Can\'t delete "Travel"',
      message: '2 entries and 1 deleted entry in Recently Deleted use it.',
      note: null,
      onlyDeleted: false,
      hasLiveEntries: true,
    });
  });

  it('uses singular only-deleted wording and transfer note for 1 deleted entry', () => {
    const usage: UsageCounts = { entries: 0, deletedEntries: 1 };
    expect(buildCantDeleteCopy('Travel', usage)).toEqual({
      title: 'Can\'t delete "Travel"',
      message: '1 deleted entry is waiting in Recently Deleted.',
      note: 'Deleting them for good also removes any deleted transfer with another account, from both accounts.',
      onlyDeleted: true,
      hasLiveEntries: false,
    });
  });

  it('uses plural only-deleted wording and transfer note for multiple deleted entries', () => {
    const usage: UsageCounts = { entries: 0, deletedEntries: 4 };
    expect(buildCantDeleteCopy('Travel', usage)).toEqual({
      title: 'Can\'t delete "Travel"',
      message: '4 deleted entries are waiting in Recently Deleted.',
      note: 'Deleting them for good also removes any deleted transfer with another account, from both accounts.',
      onlyDeleted: true,
      hasLiveEntries: false,
    });
  });

  it('lists a budget and a deleted item, and offers no purge while either uses it', () => {
    const usage: UsageCounts = { entries: 0, budgets: 1, deletedEntries: 2, deletedItems: 1 };
    expect(buildCantDeleteCopy('Travel', usage)).toEqual({
      title: 'Can\'t delete "Travel"',
      message:
        '1 budget, 2 deleted entries in Recently Deleted and 1 deleted item in Recently Deleted use it.',
      note: null,
      onlyDeleted: false,
      hasLiveEntries: false,
    });
  });

  it('does not treat an Account only a loan uses as only deleted entries', () => {
    const usage: UsageCounts = { entries: 0, loans: 1, deletedEntries: 2 };
    expect(buildCantDeleteCopy('Travel', usage)).toEqual({
      title: 'Can\'t delete "Travel"',
      message: '1 loan and 2 deleted entries in Recently Deleted use it.',
      note: null,
      onlyDeleted: false,
      hasLiveEntries: false,
    });
  });
});
