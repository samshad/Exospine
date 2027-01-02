/** Plan §5 "When the editor is gone": an upload that no editor holds for 2 s is discarded. */
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useHeldUploads } from '@/db';

import { wrapperFor } from '../testing/query-wrapper';
import { addOne, files, settle, until } from './attachment-uploads-owners-setup';
import { createWorld } from './helpers/sync-devices';
import { listed, storeOf, untilListed, uploadDevice } from './helpers/sync-uploads';

const world = createWorld();
let pass: (ms: number) => Promise<unknown>;
beforeEach(() => {
  pass = (ms) => vi.advanceTimersByTimeAsync(ms);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  world.end();
});

/** A stored file, picked when the clock of the 2 s already stands still. */
async function pickedAndDone() {
  const { device, drive } = await uploadDevice(world);
  vi.useFakeTimers();
  const id = addOne(device, 'a.png');
  await untilListed(device, ['a.png done']);
  /** Discarded: off the list and its file in the trash. */
  const discarded = async () => {
    await until(() => drive.trashedFiles().length === 1);
    expect(listed(device)).toEqual([]);
    expect(files(drive)).toEqual(['a.png trashed']);
  };
  const kept = async () => {
    await settle();
    expect(listed(device)).toEqual(['a.png done']);
    expect(files(drive)).toEqual(['a.png']);
  };
  return { device, drive, id, discarded, kept };
}

describe('the editor is gone', () => {
  it('held by nobody from the start: kept just under 2 s, discarded just over', async () => {
    const { discarded, kept } = await pickedAndDone();

    await pass(1999);
    await kept();
    await pass(2);

    await discarded();
  });

  it('given back and held again within 2 s: kept; given back for good: discarded', async () => {
    const { device, id, discarded, kept } = await pickedAndDone();
    const release = storeOf(device).hold([id]);
    await pass(60_000);
    release();
    await pass(1999);

    const again = storeOf(device).hold([id]);
    await pass(60_000);
    await kept();
    again();
    await pass(1999);
    await kept();
    await pass(2);

    await discarded();
  });

  it('two leases and one given back: kept until the other is given back too', async () => {
    const { device, id, discarded, kept } = await pickedAndDone();
    const first = storeOf(device).hold([id]);
    const second = storeOf(device).hold([id]);

    first();
    await pass(60_000);
    await kept();
    second();
    await pass(2001);

    await discarded();
  });

  it('one form unmounts and another mounts within 2 s: kept until the last is gone', async () => {
    const { device, id, discarded, kept } = await pickedAndDone();
    const ids = [id];
    const form = () =>
      renderHook(
        () => {
          useHeldUploads(ids);
        },
        { wrapper: wrapperFor(device.database) },
      );
    const expense = form();
    await pass(60_000);
    expense.unmount();
    await pass(1999);

    const transfer = form();
    await pass(60_000);
    await kept();
    transfer.unmount();
    await pass(1999);
    await kept();
    await pass(2);

    await discarded();
  });
});
