// @vitest-environment node
/** Facts "Order and time": two files go at a time, the others wait their turn. */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createWorld } from './helpers/sync-devices';
import { picked, storeOf, uploadDevice } from './helpers/sync-uploads';
import { addHeld, aWhile, gatedDrive, untilStates } from './helpers/sync-uploads-sending';

const world = createWorld();
afterEach(() => {
  vi.useRealTimers();
  world.end();
});

async function gatedDevice() {
  const gated = gatedDrive();
  const { device } = await uploadDevice(world, {}, gated.drive);
  return { ...gated, device };
}

describe('the order of sending', () => {
  it('sends two of four; each that ends, done or failed, lets the next go', async () => {
    const { device, drive, started, end } = await gatedDevice();
    addHeld(device, 'a.png', 'b.png', 'c.png', 'd.png');

    await untilStates(device, {
      'a.png': 'sending',
      'b.png': 'sending',
      'c.png': 'waiting',
      'd.png': 'waiting',
    });
    await aWhile();
    expect(started).toEqual(['a.png', 'b.png']);

    await end('b.png');
    await untilStates(device, {
      'a.png': 'sending',
      'b.png': 'done',
      'c.png': 'sending',
      'd.png': 'waiting',
    });

    drive.failNext('upload', 'full');
    await end('a.png');
    await untilStates(device, {
      'a.png': 'failed full',
      'b.png': 'done',
      'c.png': 'sending',
      'd.png': 'sending',
    });
    expect(started).toEqual(['a.png', 'b.png', 'c.png', 'd.png']);
  });

  it('discarding a file that is being sent lets the next one go', async () => {
    const { device, started, untilStarted } = await gatedDevice();
    const [a] = addHeld(device, 'a.png', 'b.png', 'c.png');
    await untilStarted('a.png', 'b.png');
    await aWhile();
    expect(started).toEqual(['a.png', 'b.png']);

    storeOf(device).discard(a?.id ?? '');

    await untilStarted('a.png', 'b.png', 'c.png');
    await untilStates(device, { 'b.png': 'sending', 'c.png': 'sending' });
  });

  it('keeps the order of the picks across several picks', async () => {
    const { device, started, end } = await gatedDevice();
    addHeld(device, 'a.png');
    addHeld(device, 'b.png', 'c.png');
    addHeld(device, 'd.png');
    await untilStates(device, {
      'a.png': 'sending',
      'b.png': 'sending',
      'c.png': 'waiting',
      'd.png': 'waiting',
    });

    await end('a.png');
    await untilStates(device, {
      'a.png': 'done',
      'b.png': 'sending',
      'c.png': 'sending',
      'd.png': 'waiting',
    });
    await end('b.png');
    await untilStates(device, {
      'a.png': 'done',
      'b.png': 'done',
      'c.png': 'sending',
      'd.png': 'sending',
    });
    expect(started).toEqual(['a.png', 'b.png', 'c.png', 'd.png']);
  });
});

describe('the time of a file', () => {
  it('rises by at least 1 ms each: one pick, a second pick, a clock set back', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { device } = await gatedDevice();
    const timesOf = (...names: string[]) =>
      storeOf(device)
        .add(names.map((name) => picked(name)))
        .map((upload) => Number(upload.createdAt));

    vi.setSystemTime(1_900_000_000_000);
    const first = timesOf('a.png', 'b.png', 'c.png');
    const sameMillisecond = timesOf('d.png', 'e.png');
    vi.setSystemTime(1_800_000_000_000);
    const setBack = timesOf('f.png', 'g.png');

    const all = [...first, ...sameMillisecond, ...setBack];
    expect(all).toHaveLength(7);
    expect(first[0]).toBe(1_900_000_000_000);
    all.slice(1).forEach((time, index) => {
      expect(time, `file ${String(index + 2)}`).toBeGreaterThanOrEqual((all[index] ?? 0) + 1);
    });
    expect(
      storeOf(device)
        .getUploads()
        .map((upload) => Number(upload.createdAt)),
    ).toEqual(all);
  });

  it('is the time of the pick when the clock has moved on', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { device } = await gatedDevice();

    vi.setSystemTime(1_900_000_000_000);
    const [early] = storeOf(device).add([picked('a.png')]);
    vi.setSystemTime(1_900_000_060_000);
    const [late] = storeOf(device).add([picked('b.png')]);

    expect([early?.createdAt, late?.createdAt]).toEqual([1_900_000_000_000, 1_900_000_060_000]);
  });
});
