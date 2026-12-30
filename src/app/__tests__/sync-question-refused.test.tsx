/**
 * Plan §10 (QB2): this Device's storage refuses the write of an answer. The old data stays whole,
 * and the same answer works afterwards.
 */
import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { holdings } from '../../db/__tests__/helpers/sync-data';
import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import { openBox, REMOVED } from './helpers/sync-boxes';
import { removedWithNews } from './helpers/sync-notice-states';
import {
  answered,
  ANSWERS,
  pressedToTheEnd,
  reasons,
  startedAgainWithNews,
  stillAsked,
} from './helpers/sync-outcomes';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
});

const REFUSED = ANSWERS.filter((one) => one.box !== REMOVED).map((one) => ({
  ...one,
  notice: one.box.notice,
}));

// Plan §10: "Storage refuses the replace | Old data whole | ... or the notice stays open".
describe('§10 storage refuses the write of an answer', () => {
  it.each(REFUSED)('$notice "$name": old data whole, still asked', async (entry) => {
    const held = await openBox(world, entry.box);
    const { b, button, user } = held;
    const before = await holdings(b);
    const copies = reasons(world.drive);
    b.disk.failWrite({ matching: /entries|sync_state/ });

    await pressedToTheEnd(held, entry.box, entry.name);

    // Before another run, which may finish the work by itself: old data whole, still asked.
    expect(await holdings(b)).toEqual(before);
    expect(b.status().notices.map((one) => one.kind)).toContain(entry.notice);
    await stillAsked(held, entry.notice, before);

    await user.click(button(entry.name));

    await answered(held, entry, world.drive, copies);
  });
});

// Plan §10, "Start Again": remove the marker, then upload, then merge. Only the merge writes here,
// so the marker is already gone and there is no question left: the next run finishes the work.
// A removed Device that has nothing new to take in writes nothing: it is given something.
describe('§10 storage refuses the merge of "Start Again" after a removal', () => {
  it('old data whole and the run failed; the next run takes everything in', async () => {
    const box = { ...REMOVED, setUp: removedWithNews };
    const held = await openBox(world, box);
    const { b } = held;
    const before = await holdings(b);
    b.disk.failWrite({ matching: /entries|sync_state/ });

    await pressedToTheEnd(held, box, 'Start Again');

    expect(await holdings(b)).toEqual(before);
    expect(b.status().trouble).toBe('failed');

    await b.check();

    await startedAgainWithNews(held, world.drive);
    expect(b.status().trouble).toBeNull();
    expect(b.status().notices).toEqual([]);
  });
});
