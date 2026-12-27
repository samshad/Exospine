// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { OPEN_RETRY, retryOpen } from '../retry-open';
import { poolOptions } from '../pool-options';

describe('poolOptions', () => {
  it('preserves the pool on a failed install, first try and retry alike', () => {
    // Without preserveOnInitFailure, a failed install deletes the whole database.
    expect(poolOptions({ retry: false }).preserveOnInitFailure).toBe(true);
    expect(poolOptions({ retry: true }).preserveOnInitFailure).toBe(true);
  });

  it('forces a re-init only on retries', () => {
    expect(poolOptions({ retry: false }).forceReinitIfPreviouslyFailed).toBe(false);
    expect(poolOptions({ retry: true }).forceReinitIfPreviouslyFailed).toBe(true);
  });

  it('names the pool and its folder', () => {
    expect(poolOptions({ retry: false })).toMatchObject({
      name: 'exospine',
      directory: '/exospine',
    });
  });

  it('gives every retried attempt the preserving options', async () => {
    const seen: unknown[] = [];
    await retryOpen(
      (retry) => {
        seen.push(poolOptions({ retry }));
        return retry ? Promise.resolve('open') : Promise.reject(new Error('busy'));
      },
      () => Promise.resolve(),
      OPEN_RETRY,
    );
    expect(seen).toHaveLength(2);
    expect(seen[0]).toMatchObject({
      preserveOnInitFailure: true,
      forceReinitIfPreviouslyFailed: false,
    });
    expect(seen[1]).toMatchObject({
      preserveOnInitFailure: true,
      forceReinitIfPreviouslyFailed: true,
    });
  });
});
