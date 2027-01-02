/**
 * M5.5 build plan §6, `.tmp/m5.5-qa3-autopay-facts.md` and `.tmp/m5.5-a4a-qa-facts.md`:
 * checks the returned answers of Auto-pay (`{ paid, goalStops }`) and Mark paid (`ResolveResult`)
 * around a late link. The bill is 45.00 monthly, due 5 Dec; today is 10 Dec.
 */
import { planResolution, RESOLUTION_FIELDS, utcMillis } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { type ResolveResult, useResolve } from '../hooks/use-resolution-writes';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import { wrapperFor } from '../testing/query-wrapper';
import type { Saves } from './helpers/attachment-saves';
import { links, NEIGHBOUR_LINK } from './helpers/attachment-saves-rows';
import {
  holdWrite,
  LINK,
  openSaves,
  pause,
  stored,
  withNeighbour,
} from './helpers/attachment-saves-s5';
import { later, nothingTrashed } from './helpers/attachment-saves-s6';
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
  const hooks = renderHook(() => ({ resolve: useResolve(), run: useAutoPayRun() }), {
    wrapper,
  }).result;
  return { app, finish, id, hooks };
}

type Setup = Awaited<ReturnType<typeof billWithUpload>>;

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

async function expectLinkedOnce(app: Saves) {
  await app.settled();
  await later();
  expect(await links(app.device)).toEqual(LINKED);
  expect(app.messages()).toEqual([]);
  nothingTrashed(app);
}

function expectResolveAnswer(result: ResolveResult) {
  expect(result.settled).toEqual([]);
  expect(result.heldBack).toBeUndefined();
  expect(result.unchecked).toBeUndefined();
  expect(result.undo).toHaveLength(1);
  expect(result.undo[0]?.before.map((row) => row.id)).toEqual([eid('e1')]);
  expect(result.undo[0]?.written.map((row) => row.id)).toEqual([eid('e1')]);
  expect(result.undo[0]?.next.map((row) => row.id)).toEqual([eid('e1_n1')]);
}

async function around<T>(
  { app, finish, id }: Setup,
  held: boolean,
  work: () => Promise<T>,
): Promise<T> {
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
  await expectLinkedOnce(app);
  return result as T;
}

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

describe.each([
  ['with its write held until the file is up', true],
  ['pressed in the moment the upload finishes', false],
])(
  'Auto-pay and Mark paid answers %s',
  (_name, held) => {
    it('Auto-pay run 1 time reports the one paid bill', async () => {
      const setup = await billWithUpload();
      const answers = await around(setup, held, () =>
        Promise.all([setup.hooks.current.run.mutateAsync({ today: day('2026-12-10') })]),
      );

      expect(answers).toEqual([{ paid: 1, goalStops: 0 }]);
      expect(await stored(setup.app)).toEqual(
        withNeighbour(line('e1', 'posted', '2026-12-05'), NEXT),
      );
    });

    it('Mark paid returns clean ResolveResult with undo for e1', async () => {
      const setup = await billWithUpload();
      const plan = await payPlan(setup.app);

      const result = await around(setup, held, () =>
        setup.hooks.current.resolve.mutateAsync({ plans: [plan], fields: RESOLUTION_FIELDS }),
      );

      expectResolveAnswer(result);
      expect(await stored(setup.app)).toEqual(
        withNeighbour(line('e1', 'posted', '2026-12-10'), NEXT),
      );
    });
  },
  20_000,
);

describe.each([
  { state: 'its write is held', arrive: linkHeld },
  { state: 'storage keeps it', arrive: linkKept },
])('Mark paid answer while the late link has $state', ({ arrive }) => {
  it('returns clean ResolveResult with undo for e1', async () => {
    const setup = await billWithUpload();
    const plan = await payPlan(setup.app);
    const goOn = await arrive(setup);
    expect(await links(setup.app.device)).toEqual([NEIGHBOUR_LINK]);

    let failed: unknown = null;
    let said: ResolveResult | undefined;
    let pressed: Promise<unknown> = Promise.resolve();
    await act(async () => {
      pressed = setup.hooks.current.resolve
        .mutateAsync({ plans: [plan], fields: RESOLUTION_FIELDS })
        .then(
          (value) => (said = value),
          (reason: unknown) => (failed = reason),
        );
      await pause();
    });
    await act(goOn);
    await act(() => pressed);
    await expectLinkedOnce(setup.app);

    expect(failed).toBeNull();
    expect(said).toBeDefined();
    if (!said) throw new Error('no ResolveResult');
    expectResolveAnswer(said);
    expect(await stored(setup.app)).toEqual(
      withNeighbour(line('e1', 'posted', '2026-12-10'), NEXT),
    );
  }, 20_000);
});
