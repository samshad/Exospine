import { describe, expect, it } from 'vitest';

import { groupRestoreText } from '../restore-messages';

describe('groupRestoreText', () => {
  it('says only what came back when nothing stayed', () => {
    expect(groupRestoreText(1, 0)).toBe('1 entry restored');
    expect(groupRestoreText(3, 0)).toBe('3 entries restored');
  });

  it('says "it" for one entry that stayed', () => {
    expect(groupRestoreText(2, 1)).toBe(
      '2 entries restored. 1 entry stayed in Recently Deleted because it cannot be restored yet. Restore it on its own to see why.',
    );
  });

  it('says "they" for several entries that stayed', () => {
    expect(groupRestoreText(0, 2)).toBe(
      'Nothing was restored. 2 entries stayed in Recently Deleted because they cannot be restored yet. Restore one of them on its own to see why.',
    );
  });
});
