/**
 * M5.5 build plan §6, "A late link gives way": ordinary saves keep their order, with no late link
 * about and with one that storage keeps, which goes after all other kept saves.
 */
import { act } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { AccountId } from '@/domain';
import { utcMillis } from '@/domain';

import { createAccountStatements } from '../repositories/accounts-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { binAccount } from '../testing/bin-fixture';
import { links, NEIGHBOUR_LINK, watchOrder } from './helpers/attachment-saves-rows';
import {
  entry,
  EVERYTHING,
  keptLateLink,
  LINK,
  openSaves,
  paid,
  stored,
  withNeighbour,
} from './helpers/attachment-saves-s5';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

const LATE = ['link late.png', 'entry late again'];

describe.each([
  ['with no late link about', false],
  ['with a late link that storage keeps', true],
])('the order of saves, %s', (_name, late) => {
  /** `refusing` says what storage refuses from now on; `log` is the order in which rows land. */
  async function start() {
    const app = await openSaves(world, {
      seed: [createEntryStatement(entry('same', 100))],
    });
    let lift: () => void = () => undefined;
    const own = (matching: RegExp | null) => {
      lift();
      lift = matching ? app.device.disk.refuseWrites(matching) : () => undefined;
    };
    const refusing = late ? await keptLateLink(app) : own;
    const log = await watchOrder(app.device);
    await app.device.database.client.query(
      `CREATE TRIGGER log_account AFTER INSERT ON accounts BEGIN
         INSERT INTO write_log (what) VALUES ('account ' || NEW.id); END`,
    );
    return {
      app,
      log,
      refusing,
      /** The kept saves, the late link not counted. */
      unsaved: () => app.unsaved() - (late ? 1 : 0),
      /** Storage takes everything again, and what was kept is sent. */
      back: async () => {
        refusing(null);
        await app.storageBack();
        await app.settled();
      },
      after: (...own: string[]) => (late ? [...own, ...LATE] : own),
      rows: (...own: string[]) =>
        withNeighbour(paid('same', 100), ...(late ? [paid('late', 900)] : []), ...own),
      files: () => (late ? ['late late.png', NEIGHBOUR_LINK] : [NEIGHBOUR_LINK]),
    };
  }

  it('lands three kept saves in the order they were made, counting each', async () => {
    const { app, log, refusing, unsaved, back, after, rows, files } = await start();
    refusing(EVERYTHING);

    for (const [at, id] of ['c', 'a', 'b'].entries()) {
      expect(String(await app.saveNew(entry(id, 100 * (at + 2))))).toContain('Not saved yet');
      expect(unsaved()).toBe(at + 1);
    }
    expect(await log()).toEqual([]);
    await back();

    expect(await log()).toEqual(after('entry c', 'entry a', 'entry b'));
    expect(await stored(app)).toEqual(rows(paid('c', 200), paid('a', 300), paid('b', 400)));
    expect(await links(app.device)).toEqual(files());
    expect(app.unsaved()).toBe(0);
  });

  it('stores the newer of two kept saves of one Entry, once', async () => {
    const { app, log, refusing, unsaved, back, after, files } = await start();
    refusing(EVERYTHING);

    await app.saveEdit('same', { amount: entry('same', 4500).amount });
    await app.saveEdit('same', { amount: entry('same', 6000).amount });
    expect(unsaved()).toBe(1);
    await back();

    expect(await log()).toEqual(after('entry same again'));
    expect(await stored(app)).toEqual(
      withNeighbour(paid('same', 6000), ...(late ? [paid('late', 900)] : [])),
    );
    expect(await links(app.device)).toEqual(files());
  });

  it('lands a new Entry, then a kept edit of it', async () => {
    const { app, log, refusing, unsaved, back, after, rows } = await start();
    refusing(late ? LINK : null);
    await app.saveNew(entry('new', 4500));
    refusing(EVERYTHING);

    await app.saveEdit('new', { amount: entry('new', 6000).amount });
    expect(unsaved()).toBe(1);
    await back();

    expect(await log()).toEqual(after('entry new', 'entry new again'));
    expect(await stored(app)).toEqual(rows(paid('new', 6000)));
  });

  it('lands a kept new Account, then the kept Entry on it', async () => {
    const { app, log, refusing, unsaved, back, after } = await start();
    refusing(EVERYTHING);

    await act(() =>
      app.device.database.tracker.write(
        'account:wallet',
        createAccountStatements(binAccount('wallet'), null, utcMillis(1000)),
      ),
    );
    await app.saveNew(entry('on', 700, { accountId: 'wallet' as AccountId }));
    expect(unsaved()).toBe(2);
    await back();

    expect(await log()).toEqual(after('account wallet', 'entry on'));
    expect(await stored(app)).toContain('on posted 700 outflow wallet 2026-12-05 -');
    expect(app.unsaved()).toBe(0);
  });

  /**
   * Today's rule, save-tracker-pass.test.ts "saves a later change when an earlier change keeps
   * failing" and "tries every pending change once per pass, in the order written": a new write
   * does not wait for a kept one that still fails; what is tried together goes as written.
   */
  it('lets a new save, which storage takes, go as it does without a late link', async () => {
    const { app, log, refusing, unsaved, back, rows, files } = await start();
    refusing(late ? LINK : null);
    app.device.disk.failWrite({ matching: /INSERT INTO entries/i });
    await app.saveNew(entry('a', 200));
    expect(unsaved()).toBe(1);

    expect(await app.saveNew(entry('b', 300))).toBeNull();
    await back();

    const seen = await log();
    expect(seen.filter((what) => !LATE.includes(what))).toEqual(['entry a', 'entry b']);
    if (late) expect(seen.slice(-2)).toEqual(LATE);
    expect(await stored(app)).toEqual(rows(paid('a', 200), paid('b', 300)));
    expect(await links(app.device)).toEqual(files());
  });

  it.each(['finish', 'settle'] as const)(
    'has stored everything when %s() ends, before a handover',
    async (how) => {
      const { app, log, refusing, after, rows, files } = await start();
      refusing(EVERYTHING);
      await app.saveNew(entry('a', 200));
      await app.saveNew(entry('b', 300));
      refusing(null);

      const { tracker } = app.device.database;
      await act(async () => {
        if (how === 'finish') await tracker.finish();
        else expect(await tracker.settle(5000)).toBe(true);
      });

      expect(await log()).toEqual(after('entry a', 'entry b'));
      expect(await stored(app)).toEqual(rows(paid('a', 200), paid('b', 300)));
      expect(await links(app.device)).toEqual(files());
      expect(app.unsaved()).toBe(0);
    },
  );
});
