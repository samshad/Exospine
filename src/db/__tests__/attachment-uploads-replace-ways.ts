/** Every way that replaces all rows (facts of A3), each started as the app starts it. */
import { act, renderHook } from '@testing-library/react';
import { expect } from 'vitest';

import type { MinorUnits } from '@/domain';

import { useBackupRestore } from '../hooks/use-backup-restore';
import { wrapperFor } from '../testing/query-wrapper';
import { KEPT, MINE, money, OLD, RECEIPT, RENT, SEED } from './attachment-uploads-replace-setup';
import { clearHere } from './helpers/sync-clear';
import type { Device, World } from './helpers/sync-devices';
import { entryStatement } from './helpers/sync-data';
import { paid } from './helpers/sync-replace-checks';
import { backupOf, behindBack, noticeKinds, restoreOn } from './helpers/sync-scenarios';
import { uploadDevice } from './helpers/sync-uploads';

export interface Way {
  name: string;
  /** The Device that picks the files, and how its way is started. */
  setUp(world: World): Promise<Awaited<ReturnType<typeof uploadDevice>> & { press: Press }>;
  /** The Entries on the Device before, and after the way lands. */
  before: string[];
  after: string[];
  /** The receipt rows before, and after the way lands. */
  receipts: { before: string[]; after: string[] };
}

type Press = () => Promise<unknown>;

const tied = (world: World) => uploadDevice(world, { seed: SEED });

async function restoreBox(device: Device, rawText: string) {
  const { result } = renderHook(() => useBackupRestore(), {
    wrapper: wrapperFor(device.database, device.queryClient),
  });
  await act(() => Promise.resolve());
  return () => result.current.restoreBackup.mutateAsync({ rawText, safetyBackup: false });
}

/** A Restore of a Backup made when there was only `old`. */
async function restoring(world: World, connect: boolean) {
  const made = await uploadDevice(world, { seed: [paid('old'), RECEIPT], connect });
  const text = JSON.stringify(await backupOf(made.device));
  await made.device.save('entry:mine', [paid('mine')]);
  if (connect) await made.device.quiet();
  return { ...made, press: await restoreBox(made.device, text) };
}

const rentInDrive = (world: World) =>
  world.device({ seed: [entryStatement('rent', 1000, { amount: 1100 as MinorUnits })] });

export const WAYS: Way[] = [
  {
    name: 'Clear This Device',
    async setUp(world) {
      const made = await tied(world);
      return { ...made, press: () => clearHere(made.device) };
    },
    before: [MINE, OLD],
    after: [],
    receipts: { before: [KEPT], after: [] },
  },
  {
    name: 'Erase All Data pressed here',
    async setUp(world) {
      const made = await tied(world);
      return { ...made, press: () => made.device.database.sync.eraseAll() };
    },
    before: [MINE, OLD],
    after: [],
    receipts: { before: [KEPT], after: [] },
  },
  {
    name: 'a waiting Erase',
    async setUp(world) {
      const made = await tied(world);
      // The marker cannot be written, so the Erase stays open.
      world.drive.failNext('create', 'failed');
      expect(await made.device.database.sync.eraseAll()).toEqual({ kind: 'waiting' });
      await made.device.quiet();
      expect(await money(made.device)).toEqual([MINE, OLD]);
      return { ...made, press: () => made.device.check() };
    },
    before: [MINE, OLD],
    after: [],
    receipts: { before: [KEPT], after: [] },
  },
  {
    name: 'Restore with a Drive tie',
    setUp: (world) => restoring(world, true),
    before: [MINE, OLD],
    after: [OLD],
    receipts: { before: [KEPT], after: [KEPT] },
  },
  {
    name: 'Restore without a Drive tie',
    setUp: (world) => restoring(world, false),
    before: [MINE, OLD],
    after: [OLD],
    receipts: { before: [KEPT], after: [KEPT] },
  },
  {
    // Nothing a person made is here, so it takes what Drive has without a question.
    name: 'joining, a Device with no data of its own',
    async setUp(world) {
      await rentInDrive(world);
      const made = await uploadDevice(world, { connect: false });
      return { ...made, press: () => made.device.connect() };
    },
    before: [],
    after: [RENT],
    receipts: { before: [], after: [] },
  },
  {
    name: 'Replace with my Drive data',
    async setUp(world) {
      await rentInDrive(world);
      const made = await tied(world);
      expect(noticeKinds(made.device)).toEqual(['join-choice']);
      return { ...made, press: () => made.device.database.sync.replace() };
    },
    before: [MINE, OLD],
    after: [RENT],
    receipts: { before: [KEPT], after: [] },
  },
  {
    name: 'taking over another Device’s Restore',
    async setUp(world) {
      const a = await world.device({ seed: [paid('old')] });
      const backup = await backupOf(a);
      const made = await uploadDevice(world);
      await behindBack(made.device, async () => {
        await restoreOn(a, backup);
        await made.device.save('entry:mine', [paid('mine'), RECEIPT]);
        await made.device.quiet();
      });
      return { ...made, press: () => made.device.check() };
    },
    before: [MINE, OLD],
    after: [OLD],
    receipts: { before: [KEPT], after: [] },
  },
];
