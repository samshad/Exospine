// @vitest-environment node
/** Facts of A3: "Use here" in another tab, or a lost database. */
import { afterEach, describe, expect, it } from 'vitest';

import type { CurrencyCode } from '@/domain';

import { saveKeys } from '../save/save-keys';
import { startDatabase } from '../startup/start-database';
import { uploadsOf } from '../sync/attachment-uploads';
import { createTabOwnership } from '../tabs/tab-ownership';
import { createFakeAttachmentDrive } from '../testing/fake-attachment-drive';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';
import { createFakeBrowser } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { firstRunSeed } from '../testing/seeds';
import {
  addHeld,
  fileNames,
  fourUploads,
  KEPT,
  MINE,
  MONEY_SQL,
  moneyLines,
  OLD,
  PAST_THE_LEASE,
  receiptLines,
  SEED,
  sends,
  states,
} from './attachment-uploads-replace-setup';
import { tick } from './helpers/sync-devices';
import { picked } from './helpers/sync-uploads';

let stop: () => void = () => undefined;
afterEach(() => {
  stop();
});

/** A signed-in tab that holds the real lock, and what another tab can do to it. */
async function openTab() {
  const browser = createFakeBrowser();
  const memory = await createMemoryClient();
  const drive = createFakeAttachmentDrive();
  const ownershipOf = (tabId: string) =>
    createTabOwnership({
      locks: browser.lockPort(),
      channel: browser.channelPort(),
      reload: () => undefined,
      tabId,
    });
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: ownershipOf('a'),
    // Kept open past its close, so that the stored rows can still be read.
    openClient: () => Promise.resolve({ ...memory, close: () => Promise.resolve() }),
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
    attachmentDrive: () => Promise.resolve(drive),
  });
  if (result.kind !== 'ready') throw new Error(`database did not start: ${result.kind}`);
  const { database } = result;
  stop = () => {
    database.sync.stop();
    database.session.stop();
    database.tracker.stop();
  };
  await database.session.start('ok');
  await database.tracker.write(saveKeys.preference('first'), firstRunSeed('CAD' as CurrencyCode));
  await database.tracker.write(saveKeys.preference('seed'), SEED);
  const stored = async () => ({
    money: moneyLines(await memory.query(MONEY_SQL)),
    receipts: await memory.query('SELECT * FROM entry_attachments ORDER BY id'),
  });
  return {
    drive,
    store: uploadsOf(database),
    stored,
    async useHere() {
      const other = ownershipOf('b');
      expect(await other.start()).toBe('parked');
      await other.useHere();
    },
    async lose() {
      await browser.lockPort().steal('exospine-db');
    },
  };
}

describe.each([
  ['"Use here" in another tab', 'useHere'],
  ['a lost database', 'lose'],
] as const)('uploads beside %s', (_name, press) => {
  it('everything stops, the list is empty, nothing is added or trashed', async () => {
    const tab = await openTab();
    const { store, drive } = tab;
    const uploads = await fourUploads(store, drive);
    const before = await tab.stored();
    expect(before.money).toEqual([MINE, OLD]);
    expect(receiptLines(before.receipts)).toEqual([KEPT]);
    const sent = sends(drive);

    await tab[press]();
    await tick();

    expect(states(store)).toEqual([]);
    expect(store.add([picked('after.png')])).toEqual([]);
    uploads.release();
    uploads.ids.forEach((id) => {
      store.discard(id);
      store.retry(id);
    });
    uploads.letGo();
    await tick(PAST_THE_LEASE);

    expect(states(store)).toEqual([]);
    expect(sends(drive)).toBe(sent);
    expect(fileNames(drive)).toEqual(['done.png']);
    expect(drive.calls).not.toContain('trash');
    expect(await tab.stored()).toEqual(before);
    expect(receiptLines((await tab.stored()).receipts)).toEqual([KEPT]);
  });

  it('the same add and discard work before it', async () => {
    const { store, drive } = await openTab();
    const added = addHeld(store, 'a.png');
    await tick(100);
    store.discard(added.ids[0] ?? '');
    await tick(100);

    expect(added.ids).toHaveLength(1);
    expect(drive.trashedFiles().map((file) => file.name)).toEqual(['a.png']);
  });
});
