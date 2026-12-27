/** A Budget save that waits, then a merge, then the retry (#700 with #738). */
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  closeApp,
  FOOD,
  FUN,
  GROC,
  keepSave,
  mergeAndRead,
  mergeBehindAndRetry,
  MODES,
  openForm,
  read,
  RENT,
  retry,
  SAVED,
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

describe.each(MODES)('$mode: a save that waits, then a merge, then the retry', (mode) => {
  it.each([
    ['a ticked Category', 'Zed Fun', [FOOD, RENT, FUN], SAVED],
    // As without the wait: a removed tick is told.
    ['an unticked Category', 'Zed Rent', [FOOD], TOLD],
  ])('stores the merged list with %s', async (_what, name, after, told) => {
    await openForm(mode, [GROC, RENT]);
    await tick(name);
    await keepSave();
    await mergeBehindAndRetry();
    expect(await stored(mode)).toEqual(sorted(...after));
    expect(read()).toEqual(told);
    expect(screen.queryByRole('dialog', { name: 'Edit budget' })).toBeNull();
  });
});

// Here the save must take the lists first picked from along: the stored ones are already merged.
describe.each(MODES)('$mode: a merge the form read, then a save that waits', (mode) => {
  it.each([
    ['a ticked Category', [GROC, RENT], 'Zed Fun', [FOOD, RENT, FUN], SAVED],
    ['an unticked Category', [GROC, RENT, FUN], 'Zed Rent', [FOOD, FUN], TOLD],
  ])('stores the merged list with %s', async (_what, picks, name, after, told) => {
    await openForm(mode, picks);
    await tick(name);
    await mergeAndRead();
    await keepSave();
    await retry();
    expect(await stored(mode)).toEqual(sorted(...after));
    expect(read()).toEqual(told);
    expect(screen.queryByRole('dialog', { name: 'Edit budget' })).toBeNull();
  });
});
