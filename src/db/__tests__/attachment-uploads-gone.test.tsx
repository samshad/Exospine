/** Plan §5 "When the editor is gone": an upload that no editor holds for 2 s is discarded. */
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useHeldUploads } from '@/db';

import { wrapperFor } from '../testing/query-wrapper';
import { add, addOne, files, settle, until } from './attachment-uploads-owners-setup';
import { createWorld } from './helpers/sync-devices';
import { listed, storeOf, untilListed, uploadDevice } from './helpers/sync-uploads';
import { gatedDrive, untilStates } from './helpers/sync-uploads-sending';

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

describe('the files of a form change', () => {
  it('a second file is kept with the first; the one taken out goes after 2 s', async () => {
    const { device, drive, id } = await pickedAndDone();
    const form = renderHook(
      ({ ids }) => {
        useHeldUploads(ids);
      },
      { initialProps: { ids: [id] }, wrapper: wrapperFor(device.database) },
    );
    const second = addOne(device, 'b.png');
    form.rerender({ ids: [id, second] });
    await untilListed(device, ['a.png done', 'b.png done']);
    await pass(60_000);
    await settle();
    expect(listed(device)).toEqual(['a.png done', 'b.png done']);
    expect(files(drive)).toEqual(['a.png', 'b.png']);

    form.rerender({ ids: [second] });
    await pass(2001);
    await until(() => drive.trashedFiles().length > 0);
    await settle();

    expect(listed(device)).toEqual(['b.png done']);
    expect(files(drive)).toEqual(['a.png trashed', 'b.png']);
  });
});

describe('the editor is gone while files still wait or are sent', () => {
  it('after 2 s all are off the list and no file is left outside the trash', async () => {
    const { drive, untilStarted, endAll } = gatedDrive();
    const { device } = await uploadDevice(world, {}, drive);
    vi.useFakeTimers();
    add(device, 'a.png', 'b.png', 'c.png');
    await untilStates(device, { 'a.png': 'sending', 'b.png': 'sending', 'c.png': 'waiting' });
    await untilStarted('a.png', 'b.png');

    await pass(2001);
    endAll();
    await until(() => drive.calls.includes('trash'));
    await settle();

    expect(listed(device)).toEqual([]);
    expect(drive.files().filter((file) => !file.trashed)).toEqual([]);
  });
});
