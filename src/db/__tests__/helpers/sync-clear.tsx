/** Clear This Device as the app does it, through `useClearDevice`, and its row of plan §10. */
import { renderHook } from '@testing-library/react';
import { expect } from 'vitest';

import { type ClearDeviceInput, useClearDevice } from '../../hooks/use-clear-device';
import { wrapperFor } from '../../testing/query-wrapper';
import { dataOf, deviceFiles, entryIds } from './sync-data';
import {
  AMOUNTS,
  filedMoney,
  heldMoney,
  lines,
  literal,
  paid,
  startAtEpoch,
} from './sync-replace-checks';
import type { Row } from './sync-row';
import type { Device, World } from './sync-devices';
import { safetyFiles } from './sync-scenarios';

/** One press of Clear. It rejects when nothing was cleared, and never answers on a cut Device. */
export async function clearHere(device: Device, input?: ClearDeviceInput) {
  const { result } = renderHook(() => useClearDevice(), {
    wrapper: wrapperFor(device.database, device.queryClient),
  });
  // No `act`: the cut worlds press side by side, and overlapping `act` scopes hold the press back.
  const pressed = result.current.mutateAsync(input);
  if (!device.dead) await Promise.race([pressed, untilDead(device)]);
}

const untilDead = (device: Device) =>
  new Promise<void>((done) => {
    const look = () => {
      if (device.dead) done();
      else setTimeout(look, 10);
    };
    look();
  });

/** `b` is tied and has `mine`, which Drive does not have yet. */
export async function changesWaiting(world: World) {
  startAtEpoch(world.drive, 3);
  const a = await world.device({ seed: [paid('old')] });
  const b = await world.device();
  b.net.setOffline(true);
  await b.save('entry:mine', [paid('mine')]);
  await b.quiet();
  b.net.setOffline(false);
  return { a, b };
}

export const CLEAR: Row = {
  setUp: changesWaiting,
  act: [{ on: 'b', run: (b) => clearHere(b).catch(() => undefined) }],
  faulted: 'b',
  before: { a: { old: AMOUNTS.old }, b: { mine: AMOUNTS.mine, old: AMOUNTS.old } },
  after: { a: { old: AMOUNTS.old }, b: {} },
  question: null,
  epoch: 3,
  places: { a: 3, b: 0 },
  safety: [{ reason: 'clear', of: 'b' }],
  steps: { requests: 3, writes: 2 },
  // Again only when nothing was cleared: `mine` is still here. Data that comes back without it
  // would be a second Clear that the person has to press, and `end` fails on it.
  async again(b) {
    return (await entryIds(b)).includes('mine');
  },
  // The one cut after which data does come back: a known limit, with its own test.
  apart: { fault: 'a database write whose answer is lost', step: 0 },
  // After a cut, `b` may upload `mine` before the second press; `a` then has it too.
  async end(world, { a, b }) {
    expect(await entryIds(b)).toEqual([]);
    const whole = [literal(['old']), literal(['mine', 'old'])];
    const held = await heldMoney(a);
    expect(whole).toContainEqual(held);
    expect(await filedMoney(world.drive, a)).toEqual(held);
    for (const file of deviceFiles(world.drive)) {
      expect([[], ...whole]).toContainEqual(lines(dataOf(file.text).entries));
    }
    const amounts = [...safetyFiles(world.drive), ...deviceFiles(world.drive)].flatMap((file) =>
      dataOf(file.text)
        .entries.filter((row) => row.id === 'mine')
        .map((row) => row.amount),
    );
    expect(amounts).toContain(AMOUNTS.mine);
  },
};
