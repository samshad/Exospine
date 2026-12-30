/** Plan §10 (QB1): the brake's two answers and a take-over, whole and cut after each step. */
import { describe, it } from 'vitest';

import { cutEveryStep, FAULTS, PARTS, stepsOf } from './helpers/sync-cuts';
import { APPLY, KEEP, TAKE_OVER } from './helpers/sync-rows';

describe.each([
  ['Brake, Apply', APPLY],
  ['Brake, Keep them', KEEP],
  ['Take over a Restore', TAKE_OVER],
])('§10 %s', (name, row) => {
  it('the good path, whole', async () => {
    const steps = await stepsOf(row);
    console.info(`${name}: ${steps.requests.join(' ')}; ${String(steps.writes)} writes`);
  });

  describe.each(FAULTS)('cut off after each step: %s', (fault) => {
    it.each(PARTS)('every eighth step, from step %i on', async (part) => {
      await cutEveryStep(row, fault, part);
    });
  });
});
