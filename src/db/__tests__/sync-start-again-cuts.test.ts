/** Plan §10 (QB1): Start Again, after an erase and after a removal. The second stores nothing. */
import { describe, expect, it } from 'vitest';

import { cutEveryStep, FAULTS, stepsOf } from './helpers/sync-cuts';
import { AFTER_ERASE, AFTER_REMOVAL, REMOVED_BEHIND } from './helpers/sync-replace-rows';

describe.each([
  ['Start Again after an erase', AFTER_ERASE],
  ['Start Again after a removal', AFTER_REMOVAL],
  ['Start Again, removed and behind', REMOVED_BEHIND],
])('§10 %s', (name, row) => {
  it('the good path, whole, in the expected number of steps', async () => {
    const { requests, writes } = await stepsOf(row);
    console.info(`${name}: ${requests.join(' ')}; ${String(writes)} writes`);
    expect({ requests: requests.length, writes }).toEqual(row.steps);
  });

  // A removal stores nothing here (`steps.writes` is 0), so it has no write to cut.
  it.each(row.steps.writes > 0 ? FAULTS : FAULTS.slice(0, 2))(
    'cut off after each step: %s',
    async (fault) => {
      await cutEveryStep(row, fault);
    },
  );
});
