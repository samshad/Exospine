// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { retryOpen } from '../worker/retry-open';

const LIMITS = { attempts: 3, delayMs: 250 };

describe('retryOpen', () => {
  it('succeeds on the third attempt, waiting between attempts', async () => {
    const open = vi
      .fn<(retry: boolean) => Promise<string>>()
      .mockRejectedValueOnce(new Error('held'))
      .mockRejectedValueOnce(new Error('held'))
      .mockResolvedValueOnce('open');
    const sleep = vi.fn(() => Promise.resolve());

    expect(await retryOpen(open, sleep, LIMITS)).toBe('open');
    expect(open.mock.calls.map(([retry]) => retry)).toEqual([false, true, true]);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(250);
  });

  it('gives up after the limit with the last error', async () => {
    let n = 0;
    const open = vi.fn(() => Promise.reject(new Error(`failure ${String(++n)}`)));

    await expect(retryOpen(open, () => Promise.resolve(), LIMITS)).rejects.toThrow('failure 3');
    expect(open).toHaveBeenCalledTimes(3);
  });
});
