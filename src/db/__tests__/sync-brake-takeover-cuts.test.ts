/** Plan §10 (QB1): the brake's two answers and a take-over, whole and cut after each step. */
import { describe, expect, it } from 'vitest';

import { cutEveryStep, FAULTS, stepsOf } from './helpers/sync-cuts';
import { APPLY, KEEP, TAKE_OVER } from './helpers/sync-rows';

describe.each([
  ['Brake, Apply', APPLY],
  ['Brake, Keep them', KEEP],
  ['Take over a Restore', TAKE_OVER],
])('§10 %s', (name, row) => {
  it('the good path, whole, in the expected number of steps', async () => {
    const { requests, writes } = await stepsOf(row);
    console.info(`${name}: ${requests.join(' ')}; ${String(writes)} writes`);
    expect({ requests: requests.length, writes }).toEqual(row.steps);
  });

  it.each(FAULTS)('cut off after each step: %s', async (fault) => {
    await cutEveryStep(row, fault);
  });
});
