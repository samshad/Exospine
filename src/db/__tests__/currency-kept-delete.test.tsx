import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { COIN, IN_USE, open, UNCHANGED } from './currency-writes-setup';

afterEach(() => {
  vi.useRealTimers();
});

/** Only the timers of the waits between tries; the memory database keeps its own pace. */
const fakeWaits = () =>
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });

/** Longer than the 30 s between two tries of a check, twice. */
const later = () => act(() => vi.advanceTimersByTimeAsync(61_000));

describe('a kept delete that is held back', () => {
  it('has ended: once the use is over, the currency is not removed without a press', async () => {
    const app = await open();
    await app.keep(app.remove);
    await app.useIt();
    fakeWaits();
    await app.storageBack();
    expect(await app.stored()).toEqual(UNCHANGED);
    expect(await app.markers()).toEqual([]);
    await app.useEnds();
    await later();
    expect(await app.stored()).toEqual(UNCHANGED);
    expect(await app.markers()).toEqual([]);
  });

  it('does not lose a waiting new name when the currency was in use before the press', async () => {
    const app = await open();
    await app.useIt();
    await app.keep(() => app.hooks().save.mutateAsync({ ...COIN, name: 'Points' }));
    await act(async () => {
      await expect(app.remove()).rejects.toThrow(IN_USE);
    });
    await app.storageBack();
    expect(app.unsaved()).toBe(0);
    expect(await app.lostAtNextStart()).toBe(0);
    expect(await app.stored()).toEqual([{ code: 'XYZ', name: 'Points', exponent: 0 }]);
  });

  it('pressed on a used currency says it is in use, keeps the row, leaves nothing', async () => {
    const app = await open();
    await app.useIt();
    fakeWaits();
    // Also while storage refuses: nothing is written, so there is nothing to keep.
    app.disk.failing = true;
    await act(async () => {
      await expect(app.remove()).rejects.toThrow(IN_USE);
    });
    await app.storageBack();
    await later();
    expect(await app.stored()).toEqual(UNCHANGED);
    expect(await app.markers()).toEqual([]);
    expect(app.unsaved()).toBe(0);
    expect(await app.lostAtNextStart()).toBe(0);
  });
});
