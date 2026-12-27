import { describe, expect, it, vi } from 'vitest';

import { newEntryId } from '../hooks/new-entry-id';

describe('newEntryId', () => {
  it('gives a different valid Entry id each time', () => {
    const [a, b] = [newEntryId(), newEntryId()];
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThan(0);
  });

  it('throws when the id maker gives a bad id', async () => {
    vi.resetModules();
    vi.doMock('@/shared/lib/new-id', () => ({ newId: () => '' }));
    const { newEntryId: broken } = await import('../hooks/new-entry-id');
    expect(() => broken()).toThrow('not an Entry id');
    vi.doUnmock('@/shared/lib/new-id');
  });
});
