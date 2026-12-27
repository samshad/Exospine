import { describe, expect, it } from 'vitest';

import { movedText } from '../model/bulk-move';

describe('movedText', () => {
  it('says how many rows changed Book, in the plural and the singular', () => {
    expect(movedText(3, 'Shop Visa', [], { count: 2, bookName: 'Shop' })).toBe(
      '3 moved to Shop Visa. 2 are now in Shop.',
    );
    expect(movedText(1, 'Shop Visa', [], { count: 1, bookName: 'Shop' })).toBe(
      '1 moved to Shop Visa. 1 is now in Shop.',
    );
  });

  it('adds no Book sentence when none changed', () => {
    expect(movedText(3, 'Shop Visa', [], null)).toBe('3 moved to Shop Visa.');
  });

  it('puts the Book sentence before the skip sentences', () => {
    const skipped = [{ reason: 'closed', count: 1 }] as const;
    expect(movedText(3, 'Shop Visa', skipped, { count: 2, bookName: 'Shop' })).toBe(
      '3 moved to Shop Visa. 2 are now in Shop. 1 entry on a closed account skipped.',
    );
  });
});
