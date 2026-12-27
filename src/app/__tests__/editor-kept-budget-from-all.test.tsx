/** A merged pick in the form of a Budget that counts all: it never goes on as "All" unasked (#738, #700). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  closeApp,
  elsewhere,
  keepSave,
  mergeAndRead,
  mergeBehindAndRetry,
  MODES,
  NOT_SAVED,
  openForm,
  pickMode,
  read,
  RENT,
  row,
  save,
  sorted,
  stored,
  tick,
  TOLD,
} from './helpers/budget-merged-pick';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  closeApp();
  vi.useRealTimers();
});

const READS = ['read', 'not read'] as const;
const [ONLY] = MODES;

it('"All" to "Only selected" with one pick, merged while the save waits: saves nothing', async () => {
  await openForm(ONLY, []);
  await pickMode(ONLY.mode);
  await tick('Zed Groc');
  const before = await row();
  await keepSave();
  await mergeBehindAndRetry();
  expect(await row()).toEqual(before);
  expect(read()).toEqual(NOT_SAVED);
});

it.each(READS)(
  '"All" to "Only selected" with a merged and a living pick saves the living one, the Budget %s again',
  async (budget) => {
    await openForm(ONLY, []);
    await pickMode(ONLY.mode);
    await tick('Zed Groc');
    await tick('Zed Rent');
    await mergeAndRead(budget);
    await save();
    expect(await stored(ONLY)).toEqual(sorted(RENT));
    expect(read()).toEqual(TOLD);
  },
);

// The living pick is an old one, not added now, so it does not make the Budget count only itself.
it('an old form with a merged pick saves nothing on a Budget set to "All" that it did not read', async () => {
  await openForm(ONLY, [RENT]);
  await tick('Zed Groc');
  await elsewhere(`${ONLY.column} = '[]'`);
  await mergeAndRead('not read');
  const before = await row();
  await save();
  expect(await row()).toEqual(before);
  expect(read()).toEqual(NOT_SAVED);
});
