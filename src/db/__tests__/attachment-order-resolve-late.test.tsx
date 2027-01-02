/**
 * M5.5 build plan §6: Mark paid and Auto-pay pressed while the late link is already on its way, or
 * kept by storage, do what they say. The bill is 45.00 monthly, due 5 Dec; today is 10 Dec.
 */
import { planResolution, RESOLUTION_FIELDS, utcMillis } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { type ResolveResult, useResolve, useUndoResolution } from '../hooks/use-resolution-writes';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import { wrapperFor } from '../testing/query-wrapper';
import { openSaves, type Saves } from './helpers/attachment-saves';
import { links, NEIGHBOUR_LINK, trashed } from './helpers/attachment-saves-rows';
import { LINK, pause, stored, withNeighbour } from './helpers/attachment-saves-s5';
import { createWorld } from './helpers/sync-devices';
import { amountOf, bill, day, eid } from './schedule-fixtures';

const world = createWorld();
afterEach(() => {
  world.end();
});

const line = (id: string, status: string, date: string) =>
  `${id} ${status} 4500 outflow default ${date} -`;
const NEXT = line('e1_n1', 'scheduled', '2027-01-05');

/** The bill was saved with a new title before its file was up: the link comes late. */
async function billWithUpload() {
  const app = await openSaves(world, {
    seed: [
      createEntryStatement(bill('e1', '2026-12-05', { amount: amountOf(4500), categoryId: null })),
      setAutoPaySettingStatement('repeating', true, utcMillis(1000)),
    ],
  });
  const finish = app.drive.hold('upload');
  const { id } = app.pick('bill.png');
  await waitFor(() => {
    expect(app.stateOf(id)).toBe('sending');
  });
  expect(await app.saveEdit('e1', { title: 'Rent' }, { add: [id] })).toBeNull();
  const hooks = renderHook(
    () => ({ resolve: useResolve(), undo: useUndoResolution(), run: useAutoPayRun() }),
    { wrapper: wrapperFor(app.device.database, app.device.queryClient) },
  ).result;
  return { app, finish, hooks };
}

type Setup = Awaited<ReturnType<typeof billWithUpload>>;

/** The file arrives and its link is under way; returns how to let it through. */
async function linkHeld({ app, finish }: Setup) {
  let open: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  let reached = false;
  app.device.disk.meanwhile(LINK, () => {
    reached = true;
    return gate;
  });
  finish();
  await waitFor(() => {
    expect(reached).toBe(true);
  });
  return () => {
    open();
    return Promise.resolve();
  };
}

/** The file arrives and storage keeps its link; returns how to make storage work again. */
async function linkKept({ app, finish }: Setup) {
  const lift = app.device.disk.refuseWrites(LINK);
  finish();
  await waitFor(() => {
    expect(app.unsaved()).toBe(1);
  });
  return async () => {
    lift();
    await app.storageBack();
  };
}

async function markPaid(app: Saves, hooks: Setup['hooks']) {
  const row = await getEntry(app.device.database.client, eid('e1'));
  if (!row) throw new Error('no bill');
  const plan = planResolution([row], {
    action: 'pay',
    paidOn: day('2026-12-10'),
    amount: null,
    fromNowOn: false,
    fallbackId: () => 'fb',
    stamp: 'now',
    now: utcMillis(Date.now()),
  });
  return () => hooks.current.resolve.mutateAsync({ plans: [plan], fields: RESOLUTION_FIELDS });
}

const PRESSES = [
  {
    press: 'Mark paid',
    paidOn: '2026-12-10',
    answer: expect.anything() as unknown,
    prepare: ({ app, hooks }: Setup) => markPaid(app, hooks),
  },
  {
    press: 'Auto-pay',
    paidOn: '2026-12-05',
    answer: { paid: 1, goalStops: 0 },
    prepare: ({ hooks }: Setup) =>
      Promise.resolve(() => hooks.current.run.mutateAsync({ today: day('2026-12-10') })),
  },
];

const LINKS = [
  { state: 'its write is held', arrive: linkHeld },
  { state: 'storage keeps it', arrive: linkKept },
];

async function expectLinkedOnce(app: Saves) {
  await app.settled();
  await pause();
  expect(await links(app.device)).toEqual(['e1 bill.png', NEIGHBOUR_LINK]);
  expect(app.messages()).toEqual([]);
  expect(trashed(app.drive)).toEqual([]);
  expect(app.drive.calls).not.toContain('trash');
}

describe.each(LINKS)('the late link of a bill, while $state', ({ arrive }) => {
  it.each(PRESSES)(
    '$press makes one payment and one next',
    async ({ paidOn, answer, prepare }) => {
      const setup = await billWithUpload();
      const work = await prepare(setup);
      const goOn = await arrive(setup);
      expect(await links(setup.app.device)).toEqual([NEIGHBOUR_LINK]);

      let failed: unknown = null;
      let said: unknown = null;
      let pressed: Promise<unknown> = Promise.resolve();
      await act(async () => {
        pressed = work().then(
          (value) => (said = value),
          (reason: unknown) => (failed = reason),
        );
        await pause();
      });
      await act(goOn);
      await act(() => pressed);
      await expectLinkedOnce(setup.app);

      expect(failed).toBeNull();
      expect(said).toEqual(answer);
      expect(await stored(setup.app)).toEqual(withNeighbour(line('e1', 'posted', paidOn), NEXT));
    },
    20_000,
  );
});

describe('the late link of a paid bill, while storage keeps it', () => {
  it('Undo of the Mark paid works, and the file is linked once', async () => {
    const setup = await billWithUpload();
    const pay = await markPaid(setup.app, setup.hooks);
    let batch: ResolveResult['undo'] | undefined;
    await act(async () => {
      batch = (await pay()).undo;
    });
    const goOn = await linkKept(setup);
    expect(await stored(setup.app)).toEqual(
      withNeighbour(line('e1', 'posted', '2026-12-10'), NEXT),
    );

    let undone: unknown;
    await act(async () => {
      undone = await setup.hooks.current.undo.mutateAsync(batch as never);
    });
    await act(goOn);
    await expectLinkedOnce(setup.app);

    expect(undone).toEqual({ undone: 1, refused: [] });
    expect(await stored(setup.app)).toEqual(withNeighbour(line('e1', 'scheduled', '2026-12-05')));
  }, 20_000);
});
