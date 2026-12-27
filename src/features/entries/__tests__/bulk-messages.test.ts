import { describe, expect, it } from 'vitest';

import { bulkDeletedText, nothingDeletedText } from '../model/bulk-messages';

describe('bulkDeletedText (D1)', () => {
  it('names entries and transfers, then the skip lines', () => {
    expect(bulkDeletedText({ entries: 3, transfers: 0 }, [])).toBe('Deleted 3 entries.');
    expect(bulkDeletedText({ entries: 1, transfers: 2 }, [])).toBe(
      'Deleted 1 entry and 2 transfers (both sides).',
    );
    expect(bulkDeletedText({ entries: 0, transfers: 1 }, [{ reason: 'closed', count: 3 }])).toBe(
      'Deleted 1 transfer (both sides). 3 entries on a closed account skipped.',
    );
  });
});

describe('nothing eligible (ADR 0019, D16)', () => {
  it('gives Delete the closed-account line only when closed rows were skipped', () => {
    expect(nothingDeletedText([{ reason: 'closed', count: 2 }])).toBe(
      'Nothing deleted. Closed accounts are read-only history.',
    );
    expect(nothingDeletedText([])).toBe('Nothing changed.');
  });
});
