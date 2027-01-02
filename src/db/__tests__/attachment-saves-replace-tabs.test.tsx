/** M5.5 build plan §6: "Use here" in another tab while a saved Entry's photo is going up. */
import { act } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { createTabOwnership, type TabOwnership } from '../tabs/tab-ownership';
import { createFakeBrowser } from '../testing/fake-tabs';
import type * as FakeTabs from '../testing/fake-tabs';
import type * as MemoryClientModule from '../testing/memory-client';
import { openSaves } from './helpers/attachment-saves';
import {
  GROCERIES,
  groceries,
  links,
  money,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
} from './helpers/attachment-saves-rows';
import { later, nothingTrashed, pickHeld } from './helpers/attachment-saves-s6';
import { createWorld } from './helpers/sync-devices';
import { storeOf } from './helpers/sync-uploads';

/** The ownership that the next tab of a Device gets; when absent, it owns its data for good. */
const next = vi.hoisted(() => ({ tab: null as TabOwnership | null }));

vi.mock('../testing/fake-tabs', async (original) => {
  const real = await original<typeof FakeTabs>();
  return { ...real, fixedOwnership: () => next.tab ?? real.fixedOwnership() };
});

// A tab that hands over closes its client, and the test still has to open what it had stored: the
// stored bytes are kept at the close, after which nothing can be written.
vi.mock('../testing/memory-client', async (original) => {
  const real = await original<typeof MemoryClientModule>();
  return {
    ...real,
    async createMemoryClient(...args: Parameters<typeof real.createMemoryClient>) {
      const client = await real.createMemoryClient(...args);
      let atClose: ReturnType<typeof client.exportImage> | undefined;
      return {
        ...client,
        exportImage: () => atClose ?? client.exportImage(),
        async close() {
          atClose ??= client.exportImage();
          await client.close();
        },
      };
    },
  };
});

const world = createWorld();
afterEach(() => {
  next.tab = null;
  world.end();
});

it('"Use here" during the upload: the Entry once, without the photo, no message', async () => {
  const browser = createFakeBrowser();
  const tab = () =>
    createTabOwnership({
      locks: browser.lockPort(),
      channel: browser.channelPort(),
      reload: () => undefined,
    });
  // The app's start asks for the ownership.
  const first = tab();
  next.tab = first;
  const app = await openSaves(world);
  const photo = await pickHeld(app, 'a.png');
  expect(await app.saveNew(groceries(), { add: [photo.id] })).toBeNull();
  photo.leave();

  const other = tab();
  expect(await other.start()).toBe('parked');
  await act(() => other.useHere());
  expect(first.getState()).not.toBe('active');
  expect(storeOf(app.device).getUploads()).toEqual([]);
  photo.arrive();
  await later();

  expect(app.messages()).toEqual([]);
  nothingTrashed(app);

  // What the other tab then shows: the stored data, opened anew.
  next.tab = null;
  await app.device.restart();
  app.remount();
  await world.settle();

  expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
  expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
  expect(app.messages()).toEqual([]);
  nothingTrashed(app);
}, 30_000);
