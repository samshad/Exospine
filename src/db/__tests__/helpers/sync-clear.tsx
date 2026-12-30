/** Clear This Device as the app does it, through `useClearDevice`, and its row of plan §10. */
import { act, renderHook } from '@testing-library/react';
import { expect } from 'vitest';

import { type ClearDeviceInput, useClearDevice } from '../../hooks/use-clear-device';
import { wrapperFor } from '../../testing/query-wrapper';
import { dataOf, deviceFiles, entryIds } from './sync-data';
import { AMOUNTS, heldMoney, literal, paid } from './sync-replace-checks';
import type { ReplaceRow } from './sync-replace-rows';
import type { Device, World } from './sync-devices';
import { safetyFiles } from './sync-scenarios';

/** One press of Clear. It rejects when nothing was cleared, and never answers on a cut Device. */
export async function clearHere(device: Device, input?: ClearDeviceInput) {
  const { result } = renderHook(() => useClearDevice(), {
    wrapper: wrapperFor(device.database, device.queryClient),
  });
  await act(async () => {
    const pressed = result.current.mutateAsync(input);
    if (!device.dead) await Promise.race([pressed, untilDead(device)]);
  });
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
  const a = await world.device({ seed: [paid('old')] });
  const b = await world.device();
  b.net.setOffline(true);
  await b.save('entry:mine', [paid('mine')]);
  await b.quiet();
  b.net.setOffline(false);
  return { a, b };
}

export const CLEAR: ReplaceRow = {
  setUp: changesWaiting,
  act: (b) => clearHere(b).catch(() => undefined),
  before: ['mine', 'old'],
  after: [],
  async again(b) {
    return (await entryIds(b)).length > 0;
  },
  async done(world, a, b) {
    expect(await entryIds(b)).toEqual([]);
    expect(await heldMoney(a)).toContain(literal(['old'])[0]);
    // What was waiting is not lost: a Safety Backup or a file in Drive has it.
    const amounts = [...safetyFiles(world.drive), ...deviceFiles(world.drive)].flatMap((file) =>
      dataOf(file.text)
        .entries.filter((row) => row.id === 'mine')
        .map((row) => row.amount),
    );
    expect(amounts).toContain(AMOUNTS.mine);
  },
};
