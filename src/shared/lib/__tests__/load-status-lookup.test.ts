import { describe, expect, it, vi } from 'vitest';
import type { UseQueryResult } from '@tanstack/react-query';

import { readLookup } from '../load-status';

const query = (flags: Partial<UseQueryResult<number>>) => flags as UseQueryResult<number>;

describe('readLookup', () => {
  it('is loading until the query has read', () => {
    expect(readLookup(query({ isError: false, isSuccess: false }))).toEqual({ status: 'loading' });
  });

  it('carries the data once read', () => {
    expect(readLookup(query({ isError: false, isSuccess: true, data: 3 }))).toEqual({
      status: 'read',
      data: 3,
    });
  });

  it('retries a failed query', () => {
    const refetch = vi.fn().mockResolvedValue(undefined);
    const read = readLookup(query({ isError: true, isSuccess: false, refetch }));
    if (read.status !== 'error') throw new Error('expected error');
    read.retry();
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
