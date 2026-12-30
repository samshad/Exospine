/** Plan §10 (QB1): Combine, Replace and an Untouched Device, whole and cut after each step. */
import { describe, it } from 'vitest';

import { cutEveryStep, FAULTS, PARTS, stepsOf } from './helpers/sync-cuts';
import { COMBINE, REPLACE, UNTOUCHED } from './helpers/sync-rows';

describe.each([
  ['Combine', COMBINE],
  ['Replace', REPLACE],
  ['Untouched Device', UNTOUCHED],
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
