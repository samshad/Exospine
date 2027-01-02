/**
 * M5.5 build plan §6, "The check after the save fails" and "Settling an upload": a $45.00 payment
 * on a Lent Loan of 1,000.00 whose post-save check fails while the photo is still uploading, or
 * when the write did not land because the Loan was deleted just before it.
 */
import { act, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { type EntryId, utcMillis } from '@/domain';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';

import type { DbClient } from '../client/db-client';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { failReads } from '../testing/fail-reads';
import { testLoan } from '../testing/loan-fixture';
import { openSaves, type Saves } from './helpers/attachment-saves';
import { addLinked, loanMoney, NOT_PAID, PAID } from './helpers/attachment-saves-r4';
import { links, NEIGHBOUR_LINK, trashed } from './helpers/attachment-saves-rows';
import { expectBackOnFormThenDropped, pickPhoto } from './helpers/attachment-saves-s2';
import { createWorld, tick } from './helpers/sync-devices';
import { storeOf } from './helpers/sync-uploads';
import { date, INSTALLMENTS } from './loan-action-setup';

const world = createWorld();
afterEach(() => {
  world.end();
});

function openLoan() {
  let n = 0;
  const nextId = () => `i${String((n += 1))}` as EntryId;
  return openSaves(world, {
    seed: createLoanStatements(testLoan(INSTALLMENTS), date('2026-12-01'), nextId, utcMillis(1000)),
  });
}

/**
 * Breaks every read once a write matching `pattern` is about to run, optionally running `before`
 * against the raw database client first (for example to delete the Loan in the same callback).
 */
function breakReadsOn(app: Saves, pattern: RegExp, before?: (raw: DbClient) => Promise<void>) {
  const { client } = app.device.database;
  let restore: () => void = () => undefined;
  let failed = 0;
  app.device.disk.meanwhile(pattern, async (raw) => {
    if (before) await before(raw);
    restore = failReads(client, '', Number.MAX_SAFE_INTEGER);
    const broken = client.query.bind(client);
    client.query = (sql, params) => {
      if (sql.includes('entry_attachments')) failed += 1;
      return broken(sql, params);
    };
  });
  return {
    failed: () => failed,
    repair: () => {
      restore();
    },
  };
}

describe('a $45.00 Loan payment saved with a photo still going up, and reads fail from the save on', () => {
  it('trashes nothing while reads fail, then links the photo once after reads work', async () => {
    const app = await openLoan();
    const photo = await pickPhoto(app, false);
    // An unfinished upload is not in the save transaction, so match the Entry write.
    const reads = breakReadsOn(app, /\bentries\b/i);

    const error = await addLinked(app, [photo.id]);

    expect(error).toBeInstanceOf(UncheckedSaveError);
    expect(app.drive.calls).not.toContain('trash');
    expect(app.messages()).toEqual([]);

    // Leave the form and let the upload finish while reads are still broken.
    photo.leave();
    photo.release();
    await waitFor(() => {
      expect(app.stateOf(photo.id)).toBe('done');
    });
    const afterUpload = reads.failed();
    // Past the 2 s discard window while reads continue to fail.
    await act(() => tick(3000));
    expect(reads.failed()).toBeGreaterThanOrEqual(afterUpload);
    expect(app.drive.calls).not.toContain('trash');
    expect(app.messages()).toEqual([]);

    reads.repair();
    await waitFor(
      () => {
        expect(app.stateOf(photo.id)).toBeUndefined();
      },
      { timeout: 35_000 },
    );
    await app.settled();
    await tick(500);

    expect(await loanMoney(app)).toEqual(PAID);
    expect(await links(app.device)).toEqual(['e1 a.png', NEIGHBOUR_LINK]);
    expect(trashed(app.drive)).toEqual([]);
    expect(app.drive.calls).not.toContain('trash');
    expect(app.messages()).toEqual([]);
  }, 60_000);
});

describe('a $45.00 Loan payment that did not land, and reads fail from then on', () => {
  it('keeps the upload until reads work, returns it to the form, then trashes on leave', async () => {
    const app = await openLoan();
    const photo = await pickPhoto(app, true);
    const reads = breakReadsOn(app, /entry_attachments/i, async (raw) => {
      await raw.query('DELETE FROM loans');
    });

    const error = await addLinked(app, [photo.id]);

    expect(error).toBeInstanceOf(UncheckedSaveError);
    const atSave = reads.failed();
    await act(() => tick(7000));
    expect(reads.failed()).toBeGreaterThanOrEqual(atSave + 2);
    expect(app.stateOf(photo.id)).toBe('done');
    expect(app.drive.calls).not.toContain('trash');
    expect(app.messages()).toEqual([]);

    reads.repair();
    await waitFor(
      () => {
        const upload = storeOf(app.device)
          .getUploads()
          .find((one) => one.id === photo.id);
        expect(upload?.owner.kind).toBe('editor');
      },
      { timeout: 35_000 },
    );
    expect(await loanMoney(app)).toEqual({ ...NOT_PAID, waiting: 100000 });
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
    expect(trashed(app.drive)).toEqual([]);

    await expectBackOnFormThenDropped(app, photo);
    expect(await loanMoney(app)).toEqual({ ...NOT_PAID, waiting: 100000 });
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
    expect(trashed(app.drive)).toEqual(['a.png']);
  }, 60_000);
});
