/**
 * M5.5 build plan §6: a late link is sent only while no other save is unsaved or under way and no
 * filed-return question is open, one at a time for the whole app.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { BookId, CategoryId } from '@/domain';

import { type FiledQuestionPort, FiledQuestionProvider } from '../hooks/filed-question-port';
import { useSaveEntry } from '../hooks/use-entries';
import { useBulkDelete } from '../hooks/use-bulk-writes';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import type { SelectionRow } from '../repositories/selection-rows';
import { bookSeed, categorySeed, testBook, testCategory } from '../testing/catalog-fixtures';
import { wrapperFor } from '../testing/query-wrapper';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';
import { links, NEIGHBOUR_LINK, trashed, watchOrder } from './helpers/attachment-saves-rows';
import {
  entry,
  holdWrite,
  openSaves,
  paid,
  pause,
  savedBeforeUpload,
  stored,
  withNeighbour,
} from './helpers/attachment-saves-s5';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

describe('a late link gives way', () => {
  it.each(['nothing else', 'a save under way', 'an unsaved save'] as const)(
    'with %s, it is sent when that is through',
    async (other) => {
      const app = await openSaves(world);
      const { id, finish } = await savedBeforeUpload(app, entry('late', 900), 'late.png');
      const order = await watchOrder(app.device);
      let release: () => void = () => undefined;
      let saving: Promise<unknown> = Promise.resolve();
      if (other === 'a save under way') {
        release = holdWrite(app, /INSERT INTO entries/i);
        const hook = renderHook(() => useSaveEntry(), {
          wrapper: wrapperFor(app.device.database, app.device.queryClient),
        }).result;
        saving = hook.current.mutateAsync({
          entry: entry('a', 200),
          learned: null,
          next: [],
          isNew: true,
        });
      }
      if (other === 'an unsaved save') {
        // Only the other save is refused: a link that was sent would land.
        release = app.device.disk.refuseWrites(/INSERT INTO entries/i);
        await app.saveNew(entry('a', 200));
      }

      finish();
      await waitFor(() => {
        expect(app.stateOf(id)).not.toBe('sending');
      });
      await pause();
      const early = await links(app.device);

      release();
      await act(async () => {
        await saving;
      });
      if (other === 'an unsaved save') await app.storageBack();
      await app.settled();

      const alone = other === 'nothing else';
      expect(early).toEqual(alone ? ['late late.png', NEIGHBOUR_LINK] : [NEIGHBOUR_LINK]);
      const link = ['link late.png', 'entry late again'];
      expect(await order()).toEqual(alone ? link : ['entry a', ...link]);
      expect(await stored(app)).toEqual(
        withNeighbour(paid('late', 900), ...(alone ? [] : [paid('a', 200)])),
      );
    },
  );

  it.each([
    ['yes', true, []],
    ['no', false, [4500]],
  ])(
    'while the question about a filed return is open, and goes after "%s"',
    async (_word, answer, left) => {
      let say: (value: boolean) => void = () => undefined;
      let asked = 0;
      const ask: FiledQuestionPort = () => {
        asked += 1;
        return new Promise<boolean>((resolve) => {
          say = resolve;
        });
      };
      const filing = testTaxFiling('q3');
      const taxed = entry('tax', 4500, {
        bookId: 'shop' as BookId,
        occurredOn: filing.periodStart,
        categoryId: 'cat-sales' as CategoryId,
        direction: 'inflow',
      });
      const app = await openSaves(world, {
        seed: [
          ...bookSeed([testBook({ id: 'shop' as BookId, name: 'Shop' })]),
          ...categorySeed([
            testCategory({ id: 'cat-sales' as CategoryId, name: 'Sales', kind: 'income' }),
          ]),
          taxFilingStatement(filing),
          createEntryStatement(taxed),
        ],
      });
      const { id, finish } = await savedBeforeUpload(app, entry('late', 900), 'late.png');
      const Inner = wrapperFor(app.device.database, app.device.queryClient);
      const hook = renderHook(() => useBulkDelete(), {
        wrapper: ({ children }) => (
          <FiledQuestionProvider value={ask}>
            <Inner>{children}</Inner>
          </FiledQuestionProvider>
        ),
      }).result;
      const before = await getEntry(app.device.database.client, taxed.id);
      if (!before) throw new Error('no taxed entry');
      const deleting = hook.current
        .mutateAsync({ rows: [{ entry: before } as SelectionRow] })
        .catch(() => undefined);
      await waitFor(() => {
        expect(asked).toBe(1);
      });

      finish();
      await waitFor(() => {
        expect(app.stateOf(id)).not.toBe('sending');
      });
      await pause();
      expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);

      say(answer);
      await act(async () => {
        await deleting;
      });
      await app.settled();

      expect(await links(app.device)).toEqual(['late late.png', NEIGHBOUR_LINK]);
      expect(await stored(app)).toEqual(
        withNeighbour(
          paid('late', 900),
          ...left.map((amount) => `tax posted ${String(amount)} inflow default 2026-07-01 -`),
        ),
      );
    },
  );

  it('sends two links that are ready at the same moment one after the other', async () => {
    const app = await openSaves(world);
    const first = await savedBeforeUpload(app, entry('x', 100), 'x.png');
    const second = app.pick('y.png');
    await app.saveNew(entry('y', 200), { add: [second.id] });
    const order = await watchOrder(app.device);
    const release = holdWrite(app, /entry_attachments/i);
    const writes = app.device.disk.writes();

    first.finish();
    await waitFor(() => {
      expect([app.stateOf(first.id), app.stateOf(second.id)]).toEqual(['done', 'done']);
    });
    await pause();
    expect(app.device.disk.writes() - writes).toBe(1);

    // The second link is held too: one write with both would store both at once.
    const releaseSecond = holdWrite(app, /entry_attachments/i);
    release();
    await waitFor(async () => {
      expect(await links(app.device)).not.toEqual([NEIGHBOUR_LINK]);
    });
    await pause();
    expect([
      [NEIGHBOUR_LINK, 'x x.png'],
      [NEIGHBOUR_LINK, 'y y.png'],
    ]).toContainEqual(await links(app.device));

    releaseSecond();
    await app.settled();

    const seen = await order();
    const pairs = [seen.slice(0, 2), seen.slice(2)].map(String).sort();
    expect(pairs).toEqual(['link x.png,entry x again', 'link y.png,entry y again']);
    expect(await stored(app)).toEqual(withNeighbour(paid('x', 100), paid('y', 200)));
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK, 'x x.png', 'y y.png']);
    expect(trashed(app.drive)).toEqual([]);
  });
});
