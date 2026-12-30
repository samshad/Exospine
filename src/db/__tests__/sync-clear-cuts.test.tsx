/** Plan §10 (QB1): Clear This Device, tied with changes waiting, cut after each step. */
import { describe, expect, it } from 'vitest';

import { CLEAR } from './helpers/sync-clear';
import { cutEveryStep, FAULTS, stepsOf } from './helpers/sync-cuts';

describe.each([['Clear This Device, changes waiting', CLEAR]])('§10 %s', (name, row) => {
  it('the good path, whole, in the expected number of steps', async () => {
    const { requests, writes } = await stepsOf(row);
    console.info(`${name}: ${requests.join(' ')}; ${String(writes)} writes`);
    expect({ requests: requests.length, writes }).toEqual(row.steps);
  });

  it.each(FAULTS)('cut off after each step: %s', async (fault) => {
    await cutEveryStep(row, fault);
  });
});
