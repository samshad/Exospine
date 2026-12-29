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

const ONE_KEPT =
  '1 entry stayed in Recently Deleted because it cannot be restored yet. Restore it on its own to see why.';

describe('groupRestoreText with a lost link (#700)', () => {
  it.each([
    [3, { budget: 0, goal: 1 }, '3 entries restored. The link to a goal was removed from 1 entry.'],
    [
      3,
      { budget: 3, goal: 0 },
      '3 entries restored. The link to a budget was removed from 3 entries.',
    ],
    [
      3,
      { budget: 1, goal: 3 },
      '3 entries restored. The link to a budget was removed from 1 entry. The link to a goal was removed from 3 entries.',
    ],
    [1, { budget: 1, goal: 0 }, '1 entry restored. Its link to the budget was removed.'],
  ])('%i restored, %j, nothing kept', (restored, lost, text) => {
    expect(groupRestoreText(restored, 0, lost)).toBe(text);
  });

  it.each([
    [
      { budget: 0, goal: 1 },
      `3 entries restored. The link to a goal was removed from 1 entry. ${ONE_KEPT}`,
    ],
    [
      { budget: 2, goal: 1 },
      `3 entries restored. The link to a budget was removed from 2 entries. The link to a goal was removed from 1 entry. ${ONE_KEPT}`,
    ],
  ])('the lost part %j stands before the kept part', (lost, text) => {
    expect(groupRestoreText(3, 1, lost)).toBe(text);
  });

  it('ignores a loss when nothing was restored', () => {
    expect(groupRestoreText(0, 1, { budget: 1, goal: 1 })).toBe(
      `Nothing was restored. ${ONE_KEPT}`,
    );
  });

  it('is as before without a loss', () => {
    expect(groupRestoreText(3, 0, undefined)).toBe('3 entries restored');
    expect(groupRestoreText(3, 1, undefined)).toBe(`3 entries restored. ${ONE_KEPT}`);
  });
});
