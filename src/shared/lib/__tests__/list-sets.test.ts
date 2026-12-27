import { describe, expect, it } from 'vitest';

import { sameMembers, toggled, toggledInSet } from '../list-sets';

describe('toggled', () => {
  it('adds a value that is missing and removes one that is there', () => {
    expect(toggled(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggled(['a', 'b'], 'a')).toEqual(['b']);
  });
});

describe('sameMembers', () => {
  it('ignores order and tells different lists apart', () => {
    expect(sameMembers(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(sameMembers(['a'], ['a', 'b'])).toBe(false);
    expect(sameMembers(['a', 'b'], ['a', 'c'])).toBe(false);
    expect(sameMembers([], [])).toBe(true);
  });
});

describe('toggledInSet', () => {
  it('adds a missing value, removes a present one and leaves the original set alone', () => {
    const start = new Set(['a']);
    expect([...toggledInSet(start, 'b')]).toEqual(['a', 'b']);
    expect([...toggledInSet(start, 'a')]).toEqual([]);
    expect([...start]).toEqual(['a']);
  });
});
