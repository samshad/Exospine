/** M5.5 build plan §6: an Entry of $45.00 linked to a Loan of 1,000.00, saved with Attachments. */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useArchiveLoan } from '../hooks/use-loan-writes';
import { wrapperFor } from '../testing/query-wrapper';
import type { Saves } from './helpers/attachment-saves';
import {
  addLinked,
  BOTH,
  CHANGED,
  client,
  editLinked,
  loanMoney,
  NOT_PAID,
  OLD_ONLY,
  opened,
  openWithLoan,
  PAID,
  paymentAt,
  PRINCIPAL,
  REPLACED,
} from './helpers/attachment-saves-r4';
import { links, NEIGHBOUR, removed, trashed } from './helpers/attachment-saves-rows';
import { expectBackOnFormThenDropped, pickPhoto } from './helpers/attachment-saves-s2';
import { createWorld } from './helpers/sync-devices';
import { LOAN } from './loan-action-setup';

const world = createWorld();
afterEach(() => {
  world.end();
});

describe('a new Entry linked to a Loan', () => {
  it('with a finished photo: Entry, Loan side and photo in one write, once', async () => {
    const app = await openWithLoan(world);
    const photo = await pickPhoto(app, true);
    expect(await loanMoney(app)).toEqual(NOT_PAID);
    const writes = app.device.disk.writes();

    expect(await addLinked(app, [photo.id])).toBeNull();

    expect(app.device.disk.writes() - writes).toBe(1);
    expect(await links(app.device)).toEqual(BOTH);
    await app.settled();
    expect(await loanMoney(app)).toEqual(PAID);
    expect(await links(app.device)).toEqual(BOTH);
    expect(trashed(app.drive)).toEqual([]);
  });
});

describe('an edit of a linked Entry', () => {
  it('that nobody else changed lands with its photo and its removal, in one write', async () => {
    const { app, stored } = await opened(world);
    const photo = await pickPhoto(app, true);
    const writes = app.device.disk.writes();

    expect(await editLinked(app, stored, [photo.id])).toBeNull();

    expect(app.device.disk.writes() - writes).toBe(1);
    expect(await links(app.device)).toEqual(REPLACED);
    expect(await removed(app.device)).toEqual(['at-old']);
    await app.settled();
    expect(await loanMoney(app)).toEqual(CHANGED);
    expect(await links(app.device)).toEqual(REPLACED);
    expect(app.drive.calls).not.toContain('trash');
  });

  it('somebody else changed it: no link, no removal, the photo is on the form again', async () => {
    const { app, stored } = await opened(world);
    const photo = await pickPhoto(app, true);
    await app.device.save('entry:theirs', [
      {
        sql: "UPDATE entries SET amount = 12000, updated_at = updated_at + 1 WHERE id = 'e1'",
        params: [],
      },
    ]);

    expect(await editLinked(app, stored, [photo.id])).toMatchObject({
      reason: 'not-recorded',
    });

    expect(app.stateOf(photo.id)).toBe('done');
    await expectBackOnFormThenDropped(app, photo);
    const posted = [paymentAt(12000), PRINCIPAL, NEIGHBOUR];
    expect(await loanMoney(app)).toEqual({ posted, waiting: 95500 });
    expect(await links(app.device)).toEqual(OLD_ONLY);
    expect(await removed(app.device)).toEqual([]);
  });
});

/** Archives the Loan as the app does: SRS 02 §4.8.12, its waiting Installments go for good. */
async function archive(app: Saves) {
  const { result, unmount } = renderHook(() => useArchiveLoan(), {
    wrapper: wrapperFor(app.device.database, app.device.queryClient),
  });
  await act(async () => {
    expect(await result.current.mutateAsync(LOAN)).toEqual({ kind: 'done' });
  });
  unmount();
}

const sql = (text: string) => async (app: Saves) => {
  await client(app).query(text);
};

/**
 * A guard, not a press: SRS 02 §4.8.13 refuses to delete a Loan that Entries name. The state could
 * come through Sync, from another Device that deleted the Loan before it ever saw `e1`.
 */
const deleteLoan = sql('DELETE FROM loans');

describe('a kept save of a linked Entry, and the Loan changes before it is sent', () => {
  /** Presses while storage refuses, changes the Loan, then lets storage work again. */
  async function keptPast(
    app: Saves,
    change: (app: Saves) => Promise<void>,
    press: () => Promise<unknown>,
  ) {
    const before = { money: await loanMoney(app), links: await links(app.device) };
    const works = app.device.disk.refuseWrites(/entry_attachments/i);
    expect(String(await press())).toContain('Not saved yet');
    expect({ money: await loanMoney(app), links: await links(app.device) }).toEqual(before);
    await change(app);
    works();
    await app.storageBack();
  }

  // Deleting the row alone leaves the Installments; archiving removes the waiting ones.
  const CHANGES = [
    ['deleted', deleteLoan, 100000],
    ['archived', archive, 0],
  ] as const;

  it.each(CHANGES)(
    '%s: a new one is not stored, and no photo is linked',
    async (_, change, sum) => {
      const app = await openWithLoan(world);
      const photo = await pickPhoto(app, true);

      await keptPast(app, change, () => addLinked(app, [photo.id]));

      await expectBackOnFormThenDropped(app, photo);
      expect(await loanMoney(app)).toEqual({ posted: NOT_PAID.posted, waiting: sum });
      expect(await links(app.device)).toEqual(OLD_ONLY);
    },
  );

  it('only renamed: a new one is stored with its photo, once', async () => {
    const app = await openWithLoan(world);
    const photo = await pickPhoto(app, true);

    await keptPast(app, sql("UPDATE loans SET name = 'Sam', updated_at = updated_at + 1"), () =>
      addLinked(app, [photo.id]),
    );

    await app.settled();
    expect(await loanMoney(app)).toEqual(PAID);
    expect(await links(app.device)).toEqual(BOTH);
  });

  it('Loan deleted: the edit is not stored, and the photo is on the form again', async () => {
    const { app, stored } = await opened(world);
    const photo = await pickPhoto(app, true);

    await keptPast(app, deleteLoan, () => editLinked(app, stored, [photo.id]));

    await expectBackOnFormThenDropped(app, photo);
    expect(await loanMoney(app)).toEqual(PAID);
    expect(await links(app.device)).toEqual(OLD_ONLY);
    expect(await removed(app.device)).toEqual([]);
    expect(trashed(app.drive)).toEqual(['a.png']);
  });

  it('Loan archived: the edit is stored with its photo and its removal', async () => {
    const { app, stored } = await opened(world);
    const photo = await pickPhoto(app, true);

    await keptPast(app, archive, () => editLinked(app, stored, [photo.id]));

    await app.settled();
    expect(await loanMoney(app)).toEqual({ posted: CHANGED.posted, waiting: 0 });
    expect(await links(app.device)).toEqual(REPLACED);
    expect(await removed(app.device)).toEqual(['at-old']);
    expect(app.messages()).toEqual([]);
    expect(trashed(app.drive)).toEqual([]);
    expect(app.drive.calls).not.toContain('trash');
  });
});
