// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakeBrowser } from '../testing/fake-tabs';
import { TIMINGS, type TabMessage } from '../tabs/tab-messages';
import { createTabOwnership } from '../tabs/tab-ownership';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

function newTab(browser: ReturnType<typeof createFakeBrowser>, tabId: string) {
  const reload = vi.fn();
  const channel = browser.channelPort();
  const ownership = createTabOwnership({ locks: browser.lockPort(), channel, reload, tabId });
  return { ownership, reload, channel };
}

/** An Active Tab that saves instantly, and a Parked Tab beside it. */
async function twoTabs(yieldHandler: () => Promise<void> = () => Promise.resolve()) {
  const browser = createFakeBrowser();
  const active = newTab(browser, 'a');
  active.ownership.onYieldRequested(yieldHandler);
  await active.ownership.start();
  const parked = newTab(browser, 'b');
  await parked.ownership.start();
  return { browser, active, parked };
}

describe('who owns the data', () => {
  it('makes the first tab active and every later tab parked', async () => {
    const { active, parked } = await twoTabs();

    expect(active.ownership.getState()).toBe('active');
    expect(parked.ownership.getState()).toBe('parked');
  });

  it('announces the Active Tab every second so parked tabs can hear it', async () => {
    const { browser, active } = await twoTabs();
    const heard: TabMessage[] = [];
    const listener = browser.channelPort();
    listener.onMessage((message) => heard.push(message));

    await tick(3 * TIMINGS.announceWaitMs);

    expect(heard.filter((m) => m.type === 'active-here' && m.tabId === 'a')).toHaveLength(3);
    expect(active.reload).not.toHaveBeenCalled();
  });

  it('answers a new tab that asks who is active', async () => {
    const browser = createFakeBrowser();
    const active = newTab(browser, 'a');
    await active.ownership.start();
    const heard: TabMessage[] = [];
    const late = browser.channelPort();
    late.onMessage((message) => heard.push(message));

    late.post({ type: 'who-is-active', tabId: 'z' });

    expect(heard).toContainEqual({ type: 'active-here', tabId: 'a' });
  });
});

describe('"Use here"', () => {
  it('asks the Active Tab to finish and release, then "Use here" takes the lock without waiting', async () => {
    const saved: string[] = [];
    const { active, parked } = await twoTabs(async () => {
      saved.push('flushed');
      await Promise.resolve();
    });

    await parked.ownership.useHere();

    expect(saved).toEqual(['flushed']);
    expect(parked.reload).toHaveBeenCalledTimes(1);
    expect(active.ownership.getState()).toBe('parked');
  });

  it('reloads the old tab as a Parked Tab after the 1 second grace, not before', async () => {
    const { active, parked } = await twoTabs();
    await parked.ownership.useHere();

    await tick(TIMINGS.reloadGraceMs - 1);
    expect(active.reload).not.toHaveBeenCalled();
    await tick(1);
    expect(active.reload).toHaveBeenCalledTimes(1);
  });

  it('"Use here" takes the lock after 3 seconds when the Active Tab never finishes', async () => {
    const { active, parked } = await twoTabs(() => new Promise<void>(() => undefined));
    const taking = parked.ownership.useHere();

    await tick(TIMINGS.yieldWaitMs - 1);
    expect(parked.reload).not.toHaveBeenCalled();
    await tick(1);
    await taking;

    expect(parked.reload).toHaveBeenCalledTimes(1);
    expect(active.ownership.getState()).toBe('lost');
  });

  it('stops the old tab at once when its lock is taken, and reloads it after the grace', async () => {
    const { active, parked } = await twoTabs(() => new Promise<void>(() => undefined));
    const seen: string[] = [];
    active.ownership.subscribe(() => seen.push(active.ownership.getState()));
    const taking = parked.ownership.useHere();
    await tick(TIMINGS.yieldWaitMs);
    await taking;

    expect(seen).toEqual(['lost']);
    expect(active.reload).not.toHaveBeenCalled();
    await tick(TIMINGS.reloadGraceMs);
    expect(active.reload).toHaveBeenCalledTimes(1);
  });

  it('"Use here" still works when the Active Tab throws while closing', async () => {
    const { parked } = await twoTabs(() => Promise.reject(new Error('close failed')));

    await parked.ownership.useHere();

    expect(parked.reload).toHaveBeenCalledTimes(1);
  });

  it('yields a request that arrived before the tab was ready to save', async () => {
    const browser = createFakeBrowser();
    const active = newTab(browser, 'a');
    await active.ownership.start();
    const parked = newTab(browser, 'b');
    await parked.ownership.start();
    const taking = parked.ownership.useHere();

    const handler = vi.fn(() => Promise.resolve());
    active.ownership.onYieldRequested(handler);
    await taking;

    expect(handler).toHaveBeenCalledTimes(1);
    expect(parked.reload).toHaveBeenCalledTimes(1);
  });
});

describe('a gone Active Tab', () => {
  it('lets a Parked Tab claim the lock on its first check, 0.5 s after it starts', async () => {
    const browser = createFakeBrowser();
    const holder = await browser.lockPort().tryAcquire('exospine-db');
    const parked = newTab(browser, 'b');
    await parked.ownership.start();

    holder?.release();
    await tick(TIMINGS.firstCheckMs - 1);
    expect(parked.reload).not.toHaveBeenCalled();
    await tick(1);
    expect(parked.reload).toHaveBeenCalledTimes(1);
  });

  it('claims after 10 seconds of silence plus the 0.3 second claim delay', async () => {
    const browser = createFakeBrowser();
    await browser.lockPort().tryAcquire('exospine-db');
    const parked = newTab(browser, 'b');
    await parked.ownership.start();
    await tick(TIMINGS.firstCheckMs + 1);
    browser.crashHolder();

    await tick(TIMINGS.silenceMs + TIMINGS.claimMs - 2);
    expect(parked.reload).not.toHaveBeenCalled();
    await tick(2);
    expect(parked.reload).toHaveBeenCalledTimes(1);
  });

  it('keeps waiting when silence ends but the lock is still held', async () => {
    const browser = createFakeBrowser();
    await browser.lockPort().tryAcquire('exospine-db');
    const parked = newTab(browser, 'b');
    await parked.ownership.start();

    await tick(60_000);

    expect(parked.reload).not.toHaveBeenCalled();
    expect(parked.ownership.getState()).toBe('parked');
  });

  it('never claims while the Active Tab keeps announcing itself', async () => {
    const { parked } = await twoTabs();

    await tick(60_000);

    expect(parked.reload).not.toHaveBeenCalled();
  });
});

describe('failed "Use here"', () => {
  it('rejects, stays parked and can try again', async () => {
    const browser = createFakeBrowser();
    const failing = { ...browser.lockPort(), steal: () => Promise.reject(new Error('no lock')) };
    await browser.lockPort().tryAcquire('exospine-db');
    const reload = vi.fn();
    const ownership = createTabOwnership({
      locks: failing,
      channel: browser.channelPort(),
      reload,
      tabId: 'b',
    });
    await ownership.start();

    const taking = ownership.useHere();
    const outcome = expect(taking).rejects.toThrow('no lock');
    await tick(TIMINGS.yieldWaitMs);
    await outcome;

    expect(reload).not.toHaveBeenCalled();
    expect(ownership.getState()).toBe('parked');
  });
});
