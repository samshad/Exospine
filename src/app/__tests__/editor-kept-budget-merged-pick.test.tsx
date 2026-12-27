/** A Category that is merged while the Budget form is open: what is stored and told (#700). */
import type { CategoryId } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  closeApp,
  elsewhere,
  FOOD,
  FUN,
  GROC,
  mergeAndRead,
  MODES,
  NOT_SAVED,
  openForm,
  read,
  rename,
  RENT,
  row,
  save,
  saveButton,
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

const READS = ['read', 'not read'] as const;
const GONE = 'gone' as CategoryId;

describe.each(MODES)('$mode: a merge while the form is open', (mode) => {
  it.each(READS)(
    'keeps a removed tick on the merged list and tells, the Budget %s again',
    async (budget) => {
      await openForm(mode);
      await tick('Zed Rent');
      await mergeAndRead(budget);
      await save();
      expect(await stored(mode)).toEqual(sorted(FOOD, FUN));
      expect(read()).toEqual(TOLD);
    },
  );

  it('still measures a second untick, after the merge, from the lists first picked from', async () => {
    await openForm(mode);
    await tick('Zed Rent');
    await mergeAndRead();
    await tick('Zed Fun');
    await tick('Zed Food');
    await save();
    expect(await stored(mode)).toEqual(sorted(FOOD));
    expect(read()).toEqual(TOLD);
  });

  // Nothing is lost, so only "Saved." (`budget-save-told`: all that was added is there).
  it.each(READS)('keeps an added tick on the merged list, the Budget %s again', async (budget) => {
    await openForm(mode, [GROC, RENT]);
    await tick('Zed Fun');
    await mergeAndRead(budget);
    await save();
    expect(await stored(mode)).toEqual(sorted(FOOD, RENT, FUN));
    expect(read().saved).toBe(1);
  });

  it('does not bring in the target of a Category the person had unticked', async () => {
    await openForm(mode);
    await tick('Zed Groc');
    await mergeAndRead();
    await save();
    expect(await stored(mode)).toEqual(sorted(RENT, FUN));
    expect(read()).toEqual(SAVED);
  });

  it('does not add the target of a newly ticked Category, and tells', async () => {
    await openForm(mode, [RENT]);
    await tick('Zed Groc');
    await mergeAndRead();
    await save();
    expect(await stored(mode)).toEqual(sorted(RENT));
    expect(read()).toEqual(TOLD);
  });

  it.each(READS)(
    'stores the merged list when only the name changed, the Budget %s again',
    async (budget) => {
      await openForm(mode);
      await rename();
      await mergeAndRead(budget);
      await save();
      expect(await stored(mode)).toEqual(sorted(FOOD, RENT, FUN));
      expect(read()).toEqual(SAVED);
    },
  );

  it.each([
    ['the currency', "currency = 'USD'"],
    ['the Side', "side = 'income'"],
  ])('saves nothing when %s changed elsewhere and was not read', async (_name, change) => {
    await openForm(mode);
    await tick('Zed Rent');
    await elsewhere(change);
    await mergeAndRead('not read');
    const before = await row();
    await save();
    expect(await row()).toEqual(before);
    expect(read()).toEqual(NOT_SAVED);
  });
});

describe.each(MODES)('$mode: an old row with a gone id beside a living one', (mode) => {
  it('can be saved', async () => {
    await openForm(mode, [RENT, GONE]);
    await rename();
    await save();
    expect((await stored(mode)).filter((id) => id !== GONE)).toEqual(sorted(RENT));
    expect(read()).toEqual(SAVED);
  });
});

it('"Only selected" with the last living pick unticked cannot be saved as "All"', async () => {
  const [only] = MODES;
  await openForm(only, [RENT, GONE]);
  await tick('Zed Rent');
  expect(saveButton()).toBeDisabled();
  expect(screen.queryByText(/every category counts/)).toBeNull();
  expect(await stored(only)).toEqual(sorted(RENT, GONE));
});
