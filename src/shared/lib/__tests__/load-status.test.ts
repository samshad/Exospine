import { describe, expect, it, vi } from 'vitest';

import { foldQueryStatus, loadState, retryFailed } from '../load-status';

const loading = { isError: false, isSuccess: false };
const done = { isError: false, isSuccess: true };
const failed = { isError: true, isSuccess: false };

describe('foldQueryStatus', () => {
  it('is ready once every query succeeded', () => {
    expect(foldQueryStatus([done, done])).toBe('ready');
  });
  it('is loading while any query is still on the way', () => {
    expect(foldQueryStatus([done, loading])).toBe('loading');
  });
  it('is error when any query failed, even with others loading', () => {
    expect(foldQueryStatus([loading, failed, done])).toBe('error');
  });
});

describe('retryFailed', () => {
  it('refetches only the failed queries', () => {
    const refetchOk = vi.fn(() => Promise.resolve());
    const refetchFailed = vi.fn(() => Promise.resolve());
    retryFailed([
      { ...done, refetch: refetchOk },
      { ...failed, refetch: refetchFailed },
    ]);
    expect(refetchFailed).toHaveBeenCalledTimes(1);
    expect(refetchOk).not.toHaveBeenCalled();
  });
});

describe('loadState', () => {
  it('folds the status and its retry reads only the failed queries', () => {
    const refetchOk = vi.fn(() => Promise.resolve());
    const refetchFailed = vi.fn(() => Promise.resolve());
    const state = loadState([
      { ...done, refetch: refetchOk },
      { ...failed, refetch: refetchFailed },
    ]);
    expect(state.status).toBe('error');
    state.retry();
    expect(refetchFailed).toHaveBeenCalledTimes(1);
    expect(refetchOk).not.toHaveBeenCalled();
  });
});
