/**
 * Saved uploads beside a way that replaces all rows, and beside another Device (M5.5 QA3 S6):
 * Clear and Restore as the app presses them, a write of theirs that is held, and two Devices that
 * share one Drive for files and one for Sync.
 */
import { renderHook, waitFor } from '@testing-library/react';
import { expect } from 'vitest';

import type { MinorUnits } from '@/domain';

import { useBackupRestore } from '../../hooks/use-backup-restore';
import type { Statement } from '../../client/db-client';
import { wrapperFor } from '../../testing/query-wrapper';
import { openSaves, type Saves } from './attachment-saves';
import { links, money, trashed } from './attachment-saves-rows';
import { clearHere } from './sync-clear';
import { holdings } from './sync-data';
import type { Device, World } from './sync-devices';
import { backupOf } from './sync-scenarios';

/**
 * An edit of `groceries()` that changes no value: the form's edit names at least one field, so it
 * names the amount as stored.
 */
export const SAME = { amount: 4500 as MinorUnits };

/** Past the 2 s after which an upload that nobody holds is discarded. */
export const later = () => new Promise((resolve) => setTimeout(resolve, 2500));

/** Neither a trashed file nor a request for it. */
export function nothingTrashed(app: Saves) {
  expect(trashed(app.drive)).toEqual([]);
  expect(app.drive.calls).not.toContain('trash');
}

/** Picks a file that stays on its way to Drive until `arrive` runs. `leave`: the editor closes. */
export async function pickHeld(app: Saves, name: string) {
  const arrive = app.drive.hold('upload');
  const { id, leave } = app.pick(name);
  await waitFor(() => {
    expect(app.stateOf(id)).toBe('sending');
  });
  return { id, leave, arrive };
}

/**
 * The next write that empties the Entries waits for `end`; with `refused` storage then refuses it.
 * `reached` resolves once that write waits.
 */
export function holdReplace(app: Saves, refused: boolean) {
  const matching = /DELETE FROM entries/;
  let end: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    end = resolve;
  });
  let arrived = false;
  app.device.disk.meanwhile(matching, () => {
    arrived = true;
    return gate;
  });
  if (refused) app.device.disk.failWrite({ matching });
  return {
    end: () => {
      end();
    },
    reached: () =>
      waitFor(() => {
        expect(arrived).toBe(true);
      }),
  };
}

async function restore(device: Device, rawText: string) {
  const { result } = renderHook(() => useBackupRestore(), {
    wrapper: wrapperFor(device.database, device.queryClient),
  });
  await result.current.restoreBackup.mutateAsync({ rawText, safetyBackup: false });
}

/**
 * The two presses. `prepare` is called before the saves of a test, so that a Restore brings back
 * what was stored then; it gives the press, which resolves to whether it landed.
 */
export const REPLACES = [
  {
    name: 'Clear This Device',
    after: { money: false },
    prepare: (app: Saves) =>
      Promise.resolve(() =>
        clearHere(app.device).then(
          () => true,
          () => false,
        ),
      ),
  },
  {
    name: 'Restore of a Backup',
    after: { money: true },
    async prepare(app: Saves) {
      const rawText = JSON.stringify(await backupOf(app.device));
      return () =>
        restore(app.device, rawText).then(
          () => true,
          () => false,
        );
    },
  },
] as const;

/**
 * Two signed-in Devices with equal data. `seed` is what the phone has beside the Savings Account
 * and the neighbour; the laptop takes it over with "Replace with my Drive data".
 */
export async function twoSaves(world: World, seed: readonly Statement[]) {
  const phone = await openSaves(world, { seed });
  const laptop = await openSaves(world, { files: phone.drive });
  await laptop.device.database.sync.replace();
  await laptop.device.quiet();
  await world.settle();
  return { phone, laptop };
}

export type Pair = Awaited<ReturnType<typeof twoSaves>>;

export function offline({ phone, laptop }: Pair) {
  phone.device.net.setOffline(true);
  laptop.device.net.setOffline(true);
}

/** Both come online, the phone first, and check until each has what the other saved. */
export async function sync({ phone, laptop }: Pair) {
  phone.device.net.setOffline(false);
  laptop.device.net.setOffline(false);
  for (const app of [phone, laptop, phone, laptop]) await app.device.check();
}

/** Both Devices hold these rows, equal in every column, and neither was told anything. */
export async function bothHold(
  { phone, laptop }: Pair,
  expected: { money: readonly string[]; links: readonly string[] },
) {
  for (const app of [phone, laptop]) {
    expect((await money(app.device)).sort()).toEqual([...expected.money].sort());
    expect(await links(app.device)).toEqual([...expected.links].sort());
    expect(app.messages()).toEqual([]);
    expect(app.device.status().trouble).toBeNull();
  }
  expect(await holdings(laptop.device)).toEqual(await holdings(phone.device));
}
