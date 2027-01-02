/** M5.5 build plan §6 with an Entry: storage cuts, refuses or loses the answer of the save. */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { MinorUnits } from '@/domain';

import { openSaves, type Saves } from './helpers/attachment-saves';
import {
  GROCERIES,
  groceries,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
  removed,
  trashed,
} from './helpers/attachment-saves-rows';
import { EDITED, powerSwitch, stored } from './helpers/attachment-saves-s1';
import { createWorld, tick } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

const BEFORE = { money: [NEIGHBOUR], links: [NEIGHBOUR_LINK] };
const LINKS = ['e1 a.png', NEIGHBOUR_LINK];

const SAVES = [
  {
    name: 'a new $45.00 Entry',
    prepare: () => Promise.resolve(null),
    save: (app: Saves, add: string[]) => app.saveNew(groceries(), { add }),
    before: BEFORE,
    after: { money: [GROCERIES, NEIGHBOUR], links: LINKS },
  },
  {
    name: 'an edit from $45.00 to $50.00',
    prepare: (app: Saves) => app.saveNew(groceries()),
    save: (app: Saves, add: string[]) =>
      app.saveEdit('e1', { amount: 5000 as MinorUnits }, { add }),
    before: { money: [GROCERIES, NEIGHBOUR], links: [NEIGHBOUR_LINK] },
    after: { money: [EDITED, NEIGHBOUR], links: LINKS },
  },
];

async function ready(prepare: (app: Saves) => Promise<unknown>) {
  const app = await openSaves(world);
  const power = await powerSwitch(app);
  await prepare(app);
  const receipt = await app.upload('a.png');
  const earlier = power.sent();
  return { app, receipt, power, statements: () => power.sent() - earlier };
}

describe.each(SAVES)('$name with a finished photo', ({ prepare, save, before, after }) => {
  it('cut after any of its statements: neither is stored, later both, once', async () => {
    const whole = await ready(prepare);
    await save(whole.app, [whole.receipt]);
    expect(await stored(whole.app)).toEqual(after);
    const statements = whole.statements();
    expect(statements).toBeGreaterThanOrEqual(2);

    for (let cut = 1; cut < statements; cut += 1) {
      world.end();
      const { app, receipt, power } = await ready(prepare);
      power.cutAfter(cut);
      expect(String(await save(app, [receipt]))).toContain('Not saved yet');
      expect(await stored(app), `cut after ${String(cut)}`).toEqual(before);

      power.mend();
      await app.storageBack();
      await app.settled();
      expect(await stored(app), `saved after cut ${String(cut)}`).toEqual(after);
    }
  });

  it('refused at the link: the Entry is not stored without it', async () => {
    const { app, receipt } = await ready(prepare);
    const works = app.device.disk.refuseWrites(/entry_attachments/);

    expect(String(await save(app, [receipt]))).toContain('Not saved yet');
    expect(await stored(app)).toEqual(before);

    works();
    await app.storageBack();
    await app.settled();
    expect(await stored(app)).toEqual(after);
  });

  it('answer lost and sent again: one Entry, one row, one file, nothing removed', async () => {
    const { app, receipt } = await ready(prepare);
    app.device.disk.failWrite({ done: true, matching: /entry_attachments/ });

    expect(String(await save(app, [receipt]))).toContain('Not saved yet');
    await app.storageBack();
    await app.settled();
    // A discard asks for the trash as soon as the upload leaves the list; 200 ms is ample.
    await tick(200);

    expect(await stored(app)).toEqual(after);
    expect(app.drive.files().map((file) => file.name)).toEqual(['a.png']);
    expect(trashed(app.drive)).toEqual([]);
    expect(app.drive.calls).not.toContain('trash');
    expect(await removed(app.device)).toEqual([]);
    expect(app.messages()).toEqual([]);
  });
});

describe('a kept save with one photo done and one still going up', () => {
  it('the Entry and the first land together; the second is linked after, each once', async () => {
    const app = await openSaves(world);
    const { seen } = await powerSwitch(app);
    const first = await app.upload('a.png');
    const release = app.drive.hold('upload');
    const second = app.pick('b.png').id;
    await waitFor(() => {
      expect(app.stateOf(second)).toBe('sending');
    });
    const works = app.device.disk.refuseWrites(/INSERT INTO entries/i);

    expect(String(await app.saveNew(groceries(), { add: [first, second] }))).toContain(
      'Not saved yet',
    );
    release();
    await waitFor(() => {
      expect(app.stateOf(second)).toBe('done');
    });
    expect(await stored(app)).toEqual(BEFORE);

    works();
    await app.storageBack();
    await app.settled();

    const together = { money: [GROCERIES, NEIGHBOUR], links: ['e1 a.png', NEIGHBOUR_LINK] };
    const all = { ...together, links: ['e1 a.png', 'e1 b.png', NEIGHBOUR_LINK] };
    expect(seen[0]).toEqual(together);
    expect(await stored(app)).toEqual(all);
    expect(app.messages()).toEqual([]);
    expect(trashed(app.drive)).toEqual([]);
  });
});
