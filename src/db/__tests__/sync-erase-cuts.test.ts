/** Plan §10 (QB1): Erase All Data, whole and cut after each step. */
import { describe, expect, it } from 'vitest';

import { cutEveryStep, FAULTS, stepsOf } from './helpers/sync-cuts';
import { ERASE } from './helpers/sync-replace-rows';

describe.each([['Erase All Data', ERASE]])('§10 %s', (name, row) => {
  it('the good path, whole, in the expected number of steps', async () => {
    const { requests, writes } = await stepsOf(row);
    console.info(`${name}: ${requests.join(' ')}; ${String(writes)} writes`);
    expect({ requests: requests.length, writes }).toEqual(row.steps);
  });

  it.each(FAULTS)('cut off after each step: %s', async (fault) => {
    await cutEveryStep(row, fault);
  });
});
