/** Facts of A3, "Every way that replaces all rows"; plan §5, `stop()`. */
import { afterEach, describe, expect, it } from 'vitest';

import {
  addHeld,
  fileNames,
  FIRST,
  fourUploads,
  LONG_ENOUGH,
  money,
  PAST_THE_LEASE,
  receiptLines,
  receiptRows,
  sends,
  states,
  until,
  untilStates,
} from './attachment-uploads-replace-setup';
import { WAYS } from './attachment-uploads-replace-ways';
import { createWorld, tick } from './helpers/sync-devices';
import { storeOf } from './helpers/sync-uploads';

const world = createWorld();
afterEach(() => {
  world.end();
});

describe.each(WAYS)('uploads beside $name', (way) => {
  it('it lands: the list is empty without a word, and nothing goes to the trash', async () => {
    const { device, drive, press } = await way.setUp(world);
    const store = storeOf(device);
    const uploads = await fourUploads(store, drive);
    expect(await money(device)).toEqual(way.before);
    expect(receiptLines(await receiptRows(device))).toEqual(way.receipts.before);

    await press();
    await device.quiet();

    expect(await money(device)).toEqual(way.after);
    expect(receiptLines(await receiptRows(device))).toEqual(way.receipts.after);
    expect(states(store)).toEqual([]);
    expect(store.isReplacing()).toBe(false);

    uploads.release();
    uploads.ids.forEach((id) => {
      store.discard(id);
    });
    uploads.letGo();
    await tick(PAST_THE_LEASE);
    expect(states(store)).toEqual([]);
    expect(fileNames(drive)).toEqual(['done.png']);
    expect(drive.calls).not.toContain('trash');
  });

  it('storage refuses it: nothing is sent while it is tried, and nothing is ever trashed', async () => {
    const { device, drive, press } = await way.setUp(world);
    const store = storeOf(device);
    const uploads = await fourUploads(store, drive);
    const entries = await money(device);
    const receipts = await receiptRows(device);
    expect(entries).toEqual(way.before);
    expect(receiptLines(receipts)).toEqual(way.receipts.before);

    let held = false;
    let refuse: () => void = () => undefined;
    const gate = new Promise<void>((done) => {
      refuse = done;
    });
    device.disk.meanwhile(/entries/, async () => {
      held = true;
      await gate;
      device.disk.refuseWrites(/entries/);
      throw new Error('write refused (test)');
    });
    const pressed = press().catch(() => undefined);
    await until(
      () => held,
      () => 'The way never wrote the Entries',
    );

    // While the write is under way.
    expect(store.isReplacing()).toBe(true);
    const sent = sends(drive);
    uploads.release();
    const during = addHeld(store, 'during.png');
    await tick(LONG_ENOUGH);
    expect(states(store)).toContain('during.png waiting');
    expect(sends(drive)).toBe(sent);
    expect(fileNames(drive)).toEqual(['done.png']);

    refuse();
    await pressed;
    await device.quiet();

    expect(store.isReplacing()).toBe(false);
    expect(await money(device)).toEqual(entries);
    expect(await receiptRows(device)).toEqual(receipts);
    expect(receiptLines(await receiptRows(device))).toEqual(way.receipts.before);
    expect(states(store).filter((line) => !line.startsWith('during.png'))).toEqual([
      'done.png done cutOff',
      'sending.png failed cutOff',
      'second.png failed cutOff',
      'waiting.png failed cutOff',
    ]);

    // The same store goes on working.
    during.ids.forEach((id) => {
      store.discard(id);
    });
    const after = addHeld(store, 'after.png');
    await until(
      () => states(store).includes('after.png done'),
      () => `The uploads were ${JSON.stringify(states(store))}`,
    );
    expect(drive.calls).not.toContain('trash');

    // A finished one and a failed one are discarded; another is sent again, then discarded.
    const [done = '', sending = '', second = ''] = uploads.ids;
    store.discard(done);
    store.discard(sending);
    store.retry(second);
    await until(
      () => fileNames(drive).includes('second.png'),
      () => `The files were ${JSON.stringify(fileNames(drive))}`,
    );
    store.discard(second);
    await tick(LONG_ENOUGH);
    expect(drive.calls).not.toContain('trash');

    // No editor holds what is left of the first four.
    uploads.letGo();
    await tick(PAST_THE_LEASE);
    await untilStates(store, ['after.png done']);
    expect(drive.calls).not.toContain('trash');
    expect(fileNames(drive)).toContain(FIRST[0]);

    store.discard(after.ids[0] ?? '');
    await until(
      () => drive.trashedFiles().length > 0,
      () => 'Nothing went to the trash',
    );
    expect(drive.trashedFiles().map((file) => file.name)).toEqual(['after.png']);
    expect(await money(device)).toEqual(entries);
  });
});
