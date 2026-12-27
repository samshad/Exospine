import { describe, expect, it } from 'vitest';

import { capRows } from '../cap-rows';
import { PLAN_PATH } from '../new-entry-address';
import {
  moreInPlanText,
  moreText,
  NOTHING_PINNED_TEXT,
  pinnedEmptyText,
} from '../overview-card-texts';

describe('capRows', () => {
  it('returns the first rows and how many are left', () => {
    expect(capRows([1, 2, 3, 4, 5], 3)).toEqual({ shown: [1, 2, 3], more: 2 });
  });

  it('leaves nothing over when the rows fit or match the limit exactly', () => {
    expect(capRows([1, 2], 3)).toEqual({ shown: [1, 2], more: 0 });
    expect(capRows([1, 2, 3], 3)).toEqual({ shown: [1, 2, 3], more: 0 });
    expect(capRows([], 3)).toEqual({ shown: [], more: 0 });
  });
});

describe('overview card texts', () => {
  it('gives the overflow, pinned and Plan texts', () => {
    expect(moreText(4)).toBe('+4 more');
    expect(moreInPlanText(4)).toBe('+4 more in Plan');
    expect(NOTHING_PINNED_TEXT).toBe('Nothing pinned. Pin one in Plan.');
    expect(PLAN_PATH).toBe('/plan');
  });

  it('picks the empty text: none at all, pinned but hidden, or nothing pinned', () => {
    const texts = { none: 'None', pinnedButHidden: 'Hidden' };
    expect(pinnedEmptyText({ ...texts, total: 0, anyPinned: false })).toBe('None');
    expect(pinnedEmptyText({ ...texts, total: 2, anyPinned: true })).toBe('Hidden');
    expect(pinnedEmptyText({ ...texts, total: 2, anyPinned: false })).toBe(NOTHING_PINNED_TEXT);
  });
});
