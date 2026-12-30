/** Plan §10: Restore a file, its money-write cases and when it is refused or runs as before. */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useBackupRestore } from '../hooks/use-backup-restore';
import { wrapperFor } from '../testing/query-wrapper';
import { holdings } from './helpers/sync-data';
import { copiesFor, filedMoney, heldMoney, literal, paid } from './helpers/sync-replace-checks';
import { createWorld, type Device, tick } from './helpers/sync-devices';
import { removeDevice, withOlderBackup } from './helpers/sync-replace-rows';
import { backupOf, epochMarker, noticeKinds, safetyFiles } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** The Restore box's mutation, with the text of a file. It answers with what it threw. */
async function restoreText(device: Device, rawText: string) {
  const { result } = renderHook(() => useBackupRestore(), {
    wrapper: wrapperFor(device.database, device.queryClient),
  });
  return act(() =>
    result.current.restoreBackup.mutateAsync({ rawText, safetyBackup: false }).then(
      () => null,
      (error: unknown) => String(error),
    ),
  );
}

/** Nothing changed here or in Drive. */
async function unchangedBy(b: Device, work: () => Promise<unknown>) {
  const whole = await holdings(b);
  const files = JSON.stringify(world.drive.files());
  await work();
  await b.quiet();
  expect(await holdings(b)).toEqual(whole);
  expect(JSON.stringify(world.drive.files())).toBe(files);
  expect(b.status().job).toBeNull();
}

describe('§10 Restore, tied: money-write cases', () => {
  it('the Safety Backup fails: nothing changed, and the person reads why', async () => {
    const { b, backup } = await withOlderBackup(world);
    await unchangedBy(b, async () => {
      world.drive.failNext('create', 'failed');
      const said = await restoreText(b, JSON.stringify(backup));
      expect(said).toContain("Couldn't save a Safety Backup, so nothing was changed.");
    });
  });

  it('storage refuses the replace: the old data is whole', async () => {
    const { b, backup } = await withOlderBackup(world);
    const whole = await holdings(b);
    b.disk.failWrite({ matching: /entries/ });
    const answer = await b.database.sync.restore(backup, 0);
    await b.quiet();

    expect(answer?.ok).toBe(false);
    expect(await holdings(b)).toEqual(whole);
    expect(b.status().job).toBeNull();
    expect(epochMarker(world.drive)).toMatchObject([{ epoch: 3 }]);
    expect(await filedMoney(world.drive, b)).toEqual(literal(['later', 'old']));
  });

  it('the connection drops after the replace: the upload and the marker wait', async () => {
    const { b, backup } = await withOlderBackup(world);
    b.disk.meanwhile(/DELETE FROM entries/, () => {
      b.net.setOffline(true);
      return Promise.resolve();
    });
    await b.database.sync.restore(backup, 0);
    await b.quiet();

    expect(b.disk.happened()).toBe(true);
    expect(await heldMoney(b)).toEqual(literal(['old']));
    expect(b.status().job).toBe('restore');
    expect(['offline', 'waiting']).toContain(b.status().activity);
    expect(epochMarker(world.drive)).toMatchObject([{ epoch: 3 }]);

    b.net.setOffline(false);
    await b.check();
    expect(b.status().job).toBeNull();
    expect(epochMarker(world.drive)).toMatchObject([{ epoch: 4 }]);
    expect(await filedMoney(world.drive, b)).toEqual(literal(['old']));
  });

  it('a save waiting in the Save Tracker: the Restore waits for it', async () => {
    const { b, backup } = await withOlderBackup(world);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((done) => {
      release = done;
    });
    b.disk.meanwhile(/INSERT INTO entries/, () => gate);
    const saved = b.save('entry:mine', [paid('mine')]);
    const { result } = renderHook(() => useBackupRestore(), {
      wrapper: wrapperFor(b.database, b.queryClient),
    });
    let said = null as string | null;
    await act(async () => {
      const restored = result.current.restoreBackup
        .mutateAsync({ rawText: JSON.stringify(backup), safetyBackup: false })
        .then(
          () => null,
          (error: unknown) => String(error),
        );
      await tick(200);
      // It has not copied or replaced anything while the save is under way.
      expect(safetyFiles(world.drive)).toEqual([]);
      release();
      await saved;
      said = await restored;
    });
    await b.quiet();

    // It waited, so the save is in the copy; or it did not start, and all is still here.
    if (said === null) {
      expect(copiesFor(world.drive, 'restore')).toEqual([literal(['later', 'mine', 'old'])]);
      expect(await heldMoney(b)).toEqual(literal(['old']));
    } else {
      expect(said).toContain('Exospine is still saving. Try again in a moment.');
      expect(await heldMoney(b)).toEqual(literal(['later', 'mine', 'old']));
    }
  });

  it.each([
    ['text that is no Backup', () => 'not a backup'],
    ['a Backup with an altered value', (text: string) => text.replace('"later"', '"other"')],
  ])('%s is refused before anything else', async (_name, spoil) => {
    const a = await world.device({ seed: [paid('later')] });
    const text = spoil(JSON.stringify(await backupOf(a)));
    const sent = a.net.sent.length;
    await unchangedBy(a, async () => {
      expect(await restoreText(a, text)).not.toBeNull();
    });
    expect(a.net.sent.length).toBe(sent);
  });
});

describe('§10 Restore: a Device never tied, and a Device with a notice', () => {
  it.each([false, true])('never tied restores as before (offline: %s)', async (offline) => {
    const other = await world.device({ seed: [paid('old')] });
    const backup = await backupOf(other);
    const b = await world.device({ seed: [paid('mine')], connect: false });
    if (offline) b.login.goOffline();
    else await b.database.session.signOut();
    await b.connect();
    expect(b.login.isOnline()).toBe(!offline);
    const files = JSON.stringify(world.drive.files());
    const calls = world.drive.calls.length;

    expect(await restoreText(b, JSON.stringify(backup))).toBeNull();
    await b.quiet();

    expect(await heldMoney(b)).toEqual(literal(['old']));
    expect(world.drive.calls.length).toBe(calls);
    expect(JSON.stringify(world.drive.files())).toBe(files);
    expect(b.status()).toMatchObject({ tie: null, job: null });
  });

  it.each(['erased', 'removed'])('is refused while the Device stands %s', async (standing) => {
    const { a, b, backup } = await withOlderBackup(world);
    if (standing === 'erased') {
      await a.database.sync.eraseAll();
      await a.quiet();
    } else await removeDevice(world, b);
    await b.check();
    expect(noticeKinds(b)).toEqual([standing]);

    await unchangedBy(b, async () => {
      const answer = await b.database.sync.restore(backup, 0);
      expect(answer).toMatchObject({ ok: false, error: { code: 'sync-question' } });
    });
  });
});
