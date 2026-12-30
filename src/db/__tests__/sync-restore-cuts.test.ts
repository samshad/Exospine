/** Plan §10 (QB1): Restore a file on a tied Device, whole and cut after each step. */
import { describe, expect, it } from 'vitest';

import { cutEveryStep, FAULTS, stepsOf } from './helpers/sync-cuts';
import { RESTORE } from './helpers/sync-replace-rows';

describe.each([['Restore a file, tied', RESTORE]])('§10 %s', (name, row) => {
  it('the good path, whole, in the expected number of steps', async () => {
    const { requests, writes } = await stepsOf(row);
    console.info(`${name}: ${requests.join(' ')}; ${String(writes)} writes`);
    expect({ requests: requests.length, writes }).toEqual(row.steps);
  });

  it.each(FAULTS)('cut off after each step: %s', async (fault) => {
    await cutEveryStep(row, fault);
  });
});
