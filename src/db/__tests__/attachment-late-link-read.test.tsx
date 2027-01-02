/**
 * M5.5 build plan §6: no file goes to the trash before a read has shown that it is not stored. While
 * that read fails it is tried again after 2, 4, 8 and 16 s, then every 30 s.
 */
import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { openSaves, type Saves } from './helpers/attachment-saves';
import {
  GROCERIES,
  groceries,
  links,
  money,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
  trashed,
} from './helpers/attachment-saves-rows';
import { deleteSaved, FAILED_TEXT, pickHeld } from './helpers/attachment-saves-s4';
import { createWorld, tick } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  vi.useRealTimers();
  world.end();
});

/** Every read of the Attachments fails until `repair`; `times` holds when each was asked. */
function breakReads(app: Saves) {
  const { client } = app.device.database;
  const query = client.query.bind(client);
  const times: number[] = [];
  client.query = (sql, params) => {
    if (!sql.includes('entry_attachments')) return query(sql, params);
    if (times.at(-1) !== Date.now()) times.push(Date.now());
    return Promise.reject(new Error('read failed'));
  };
  return {
    times,
    repair: () => {
      client.query = query;
    },
  };
}

/** Lets what is under way end, in real time, with the app's clock standing still. */
const rest = () => act(() => tick(200));
const pass = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
    await tick(50);
  });

const CASES = [
  {
    fate: 'the upload failed after Save',
    fails: true,
    text: FAILED_TEXT,
    stored: [GROCERIES, NEIGHBOUR],
  },
  {
    fate: 'the Entry was deleted',
    fails: false,
    text: 'The attachment was not added, because the entry was deleted.',
    stored: [NEIGHBOUR],
  },
];

/** Saves $45.00 while its photo goes up, and brings the case about. */
async function arrange(fails: boolean) {
  const app = await openSaves(world);
  const { ids, release } = await pickHeld(app, 'a.png');
  expect(await app.saveNew(groceries(), { add: ids })).toBeNull();
  if (fails) app.drive.loseAnswer('upload');
  else await deleteSaved(app);
  return { app, release };
}

describe.each(CASES)('$45.00 saved, then $fate', ({ fails, text, stored }) => {
  it('with a read that works, the file goes to the trash at once', async () => {
    const { app, release } = await arrange(fails);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: Date.now() });

    release();
    await rest();

    expect(trashed(app.drive)).toEqual(['a.png']);
    expect(app.messages()).toEqual([text]);
    expect(await money(app.device)).toEqual(stored);
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
  });

  it('with a read that fails, nothing is trashed until it works again', async () => {
    const { app, release } = await arrange(fails);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: Date.now() });
    const reads = breakReads(app);

    release();
    await rest();
    expect(reads.times).toHaveLength(1);

    const waits = [2000, 4000, 8000, 16000, 30000, 30000];
    for (const [index, wait] of waits.entries()) {
      await pass(wait - 1);
      expect(reads.times).toHaveLength(index + 1);
      await pass(1);
      expect(reads.times).toHaveLength(index + 2);
    }
    expect(app.drive.calls).not.toContain('trash');
    expect(await money(app.device)).toEqual(stored);

    reads.repair();
    await pass(30000);
    await rest();

    expect(trashed(app.drive)).toEqual(['a.png']);
    expect(app.messages()).toEqual([text]);
    expect(await money(app.device)).toEqual(stored);
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
  }, 20_000);
});
