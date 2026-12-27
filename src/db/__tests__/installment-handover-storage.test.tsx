import { act } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { TIMINGS } from '../tabs/tab-messages';
import { createTabOwnership, type TabOwnership } from '../tabs/tab-ownership';
import { createFakeBrowser } from '../testing/fake-tabs';
import { payer, setUp } from './installment-race-setup';

afterEach(() => {
  vi.useRealTimers();
});

/** One Record payment the Save Tracker keeps; storage goes on refusing writes. */
async function keptWhileRefusing(ownership?: TabOwnership) {
  const setup = await setUp(ownership);
  const { press } = payer(setup.database, setup.first.id);
  setup.disk.failing = true;
  await act(async () => {
    await expect(press(false)).rejects.toThrow('Not saved yet');
  });
  return setup;
}

it('"Use here" while storage still refuses: the payment is never written and told once', async () => {
  const setup = await keptWhileRefusing();
  await act(() => setup.handOver());
  setup.disk.failing = false;
  await act(() => setup.database.tracker.flush());
  expect(await setup.payments()).toEqual([]);
  expect(await setup.lostAtNextStart()).toBe(1);
  expect(await setup.payments()).toEqual([]);
});

it('a tab that lost the data without a handover writes the payment no more, and it is told', async () => {
  const setup = await keptWhileRefusing();
  setup.database.tracker.stop();
  setup.disk.failing = false;
  await act(() => setup.database.tracker.flush());
  expect(await setup.payments()).toEqual([]);
  expect(await setup.lostAtNextStart()).toBe(1);
});

// A known limit, older than #663: nobody can tell whether a write without an answer will land.
it('storage silent during the flush: the write may still land once, though it is told as lost', async () => {
  vi.useFakeTimers({
    shouldAdvanceTime: true,
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  });
  const browser = createFakeBrowser();
  const tabOf = (reload: () => void) =>
    createTabOwnership({ locks: browser.lockPort(), channel: browser.channelPort(), reload });
  const setup = await keptWhileRefusing(tabOf(() => undefined));
  const opened = vi.fn();
  const other = tabOf(opened);
  expect(await other.start()).toBe('parked');
  const held: (() => void)[] = [];
  setup.disk.failing = false;
  setup.disk.held = held;
  void other.useHere();
  await act(() => vi.advanceTimersByTimeAsync(TIMINGS.yieldWaitMs + 100));
  expect(held).toHaveLength(1);
  expect(opened).toHaveBeenCalledOnce();
  expect(setup.database.tracker.getState().stopped).toBe(true);
  expect(await setup.payments()).toEqual([]);
  setup.disk.held = null;
  // Storage answers again: the first tab's write was already under way.
  await act(async () => {
    held[0]?.();
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(await setup.payments()).toEqual([25000]);
  expect(await setup.lostAtNextStart()).toBe(1);
});
