import { describe, expect, it } from 'vitest';

import { filterLinkList } from '../filter-links';

describe('filterLinkList', () => {
  it('is undefined until the open list loads', () => {
    expect(filterLinkList(undefined, ['old'], true)).toBeUndefined();
  });

  it('gives the open list alone when no ids need archived ones', () => {
    expect(filterLinkList(['car'], ['old'], false)).toEqual(['car']);
  });

  it('waits for the archived list when ids need it, so no archived id is dropped early', () => {
    expect(filterLinkList(['car'], undefined, true)).toBeUndefined();
  });

  it('puts open ones first, then archived ones', () => {
    expect(filterLinkList(['car', 'boat'], ['old'], true)).toEqual(['car', 'boat', 'old']);
  });
});
