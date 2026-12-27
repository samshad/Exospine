import { describe, expect, it } from 'vitest';

import { loansPresence } from '../model/loans-list';

describe('loansPresence', () => {
  it('is null until both reads load, so no list or no-match line shows early', () => {
    expect(loansPresence(undefined, [])).toBeNull();
    expect(loansPresence([], undefined)).toBeNull();
    expect(loansPresence(undefined, undefined)).toBeNull();
  });

  it('tells none, only archived and some apart', () => {
    expect(loansPresence([], [])).toBe('none');
    expect(loansPresence([], [1])).toBe('only-archived');
    expect(loansPresence([1], [])).toBe('some');
    expect(loansPresence([1], [1])).toBe('some');
  });
});
