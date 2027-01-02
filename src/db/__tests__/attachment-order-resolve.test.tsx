/**
 * M5.5 build plan §6: a late link gives way, so Mark paid, Auto-pay and Undo that are pressed or
 * run around it do what they say. The bill is 45.00 monthly, due 5 Dec; today is 10 Dec.
 */
import { planResolution, RESOLUTION_FIELDS, utcMillis } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { type ResolveResult, useResolve, useUndoResolution } from '../hooks/use-resolution-writes';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import { wrapperFor } from '../testing/query-wrapper';
import { links, NEIGHBOUR_LINK } from './helpers/attachment-saves-rows';
import { holdWrite, openSaves, pause, stored, withNeighbour } from './helpers/attachment-saves-s5';
import { later, nothingTrashed } from './helpers/attachment-saves-s6';
import type { Saves } from './helpers/attachment-saves';
import { createWorld } from './helpers/sync-devices';
import { amountOf, bill, day, eid } from './schedule-fixtures';

const world = createWorld();
afterEach(() => {
  world.end();
});

const ROW = bill('e1', '2026-12-05', { amount: amountOf(4500), categoryId: null });
const line = (id: string, status: string, date: string) =>
  `${id} ${status} 4500 outflow default ${date} -`;
const NEXT = line('e1_n1', 'scheduled', '2027-01-05');
const LINKED = ['e1 bill.png', NEIGHBOUR_LINK];

/** The bill waits for its file: an edit of its title was saved before the file was up. */
async function billWithUpload() {
  const app = await openSaves(world, {
    seed: [
      createEntryStatement(ROW),
      setAutoPaySettingStatement('repeating', true, utcMillis(1000)),
    ],
  });
  const finish = app.drive.hold('upload');
  const { id } = app.pick('bill.png');
  await waitFor(() => {
    expect(app.stateOf(id)).toBe('sending');
  });
  expect(await app.saveEdit('e1', { title: 'Rent' }, { add: [id] })).toBeNull();
  const wrapper = wrapperFor(app.device.database, app.device.queryClient);
  const hooks = renderHook(
    () => ({ resolve: useResolve(), undo: useUndoResolution(), run: useAutoPayRun() }),
    { wrapper },
  ).result;
  return { app, finish, id, hooks };
}

async function payPlan(app: Saves) {
  const row = await getEntry(app.device.database.client, eid('e1'));
  if (!row) throw new Error('no bill');
  return planResolution([row], {
    action: 'pay',
    paidOn: day('2026-12-10'),
    amount: null,
    fromNowOn: false,
    fallbackId: () => 'fb',
    stamp: 'now',
    now: utcMillis(Date.now()),
  });
}

/**
 * Presses `work` so that it is under way when the file arrives. Nothing is linked before it is
 * through: `held` keeps its write back until the file is up.
 */
async function around<T>(
  { app, finish, id }: Awaited<ReturnType<typeof billWithUpload>>,
  held: boolean,
  work: () => Promise<T>,
) {
  const release = held ? holdWrite(app, /entries/i) : () => undefined;
  const pressed = work();
  finish();
  if (held) {
    await waitFor(() => {
      expect(app.stateOf(id)).not.toBe('sending');
    });
    await pause();
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
  }
  release();
  let result: T | undefined;
  await act(async () => {
    result = await pressed;
  });
  await app.settled();
  // A trash request can be sent after the app has settled.
  await later();
  expect(await links(app.device)).toEqual(LINKED);
  expect(app.messages()).toEqual([]);
  nothingTrashed(app);
  return result as T;
}

describe.each([
  ['with its write held until the file is up', true],
  ['pressed in the moment the upload finishes', false],
])(
  '%s',
  (_name, held) => {
    it('Mark paid of the bill makes one payment and one next', async () => {
      const setup = await billWithUpload();
      const plan = await payPlan(setup.app);

      await around(setup, held, () =>
        setup.hooks.current.resolve.mutateAsync({ plans: [plan], fields: RESOLUTION_FIELDS }),
      );

      expect(await stored(setup.app)).toEqual(
        withNeighbour(line('e1', 'posted', '2026-12-10'), NEXT),
      );
    });

    it.each([1, 2])('Auto-pay run %i time(s) makes one payment and one next', async (times) => {
      const setup = await billWithUpload();
      const run = () => setup.hooks.current.run.mutateAsync({ today: day('2026-12-10') });

      await around(setup, held, () => Promise.all(Array.from({ length: times }, run)));

      expect(await stored(setup.app)).toEqual(
        withNeighbour(line('e1', 'posted', '2026-12-05'), NEXT),
      );
    });

    it('Undo of a Mark paid works, and the file comes after on the waiting bill', async () => {
      const setup = await billWithUpload();
      const plan = await payPlan(setup.app);
      let batch: ResolveResult['undo'] | undefined;
      await act(async () => {
        batch = (
          await setup.hooks.current.resolve.mutateAsync({
            plans: [plan],
            fields: RESOLUTION_FIELDS,
          })
        ).undo;
      });
      expect(await links(setup.app.device)).toEqual([NEIGHBOUR_LINK]);

      const undone = await around(setup, held, () =>
        setup.hooks.current.undo.mutateAsync(batch as never),
      );

      expect(undone).toEqual({ undone: 1, refused: [] });
      expect(await stored(setup.app)).toEqual(withNeighbour(line('e1', 'scheduled', '2026-12-05')));
    });
  },
  20_000,
);
