/** A merged pick beside a change of the mode, and in a new Budget (#700). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  closeApp,
  mergeAndRead,
  MODES,
  NOT_SAVED,
  openForm,
  openNewForm,
  pickMode,
  read,
  RENT,
  row,
  save,
  saveButton,
  sorted,
  stored,
  tick,
} from './helpers/budget-merged-pick';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  closeApp();
  vi.useRealTimers();
});

describe.each(MODES)('a merged pick while "$mode" is changed to "$other"', (mode) => {
  it.each(['read', 'not read'] as const)('saves nothing, the Budget %s again', async (budget) => {
    await openForm(mode, [RENT]);
    await tick('Zed Groc');
    await pickMode(mode.other);
    await mergeAndRead(budget);
    const before = await row();
    await save();
    expect(await row()).toEqual(before);
    expect(read()).toEqual(NOT_SAVED);
  });
});

it('"All" to "All except" with only a merged pick saves nothing', async () => {
  const [only, except] = MODES;
  await openForm(except, []);
  await pickMode(except.mode);
  await tick('Zed Groc');
  await mergeAndRead();
  const before = await row();
  await save();
  expect(await row()).toEqual(before);
  expect([await stored(only), await stored(except)]).toEqual([sorted(), sorted()]);
  expect(read()).toEqual(NOT_SAVED);
});

describe.each(MODES)('a new Budget, "$mode", with a merged pick', ({ mode }) => {
  it('keeps Save off, though another pick is living', async () => {
    await openNewForm();
    await pickMode(mode, 'New budget');
    await tick('Zed Groc', 'New budget');
    await tick('Zed Rent', 'New budget');
    expect(saveButton('New budget')).toBeEnabled();
    await mergeAndRead('read', 'New budget');
    expect(saveButton('New budget')).toBeDisabled();
  });
});
