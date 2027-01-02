/** Undo of Mark paid after the next one got a receipt (M5.5 build plan §6 "Undo", story 35). */
import {
  linkAttachmentStatement,
  stampEntryStatement,
} from '@/db/repositories/attachments-repository';
import { entrySeed, testEntry } from '@/db/testing';
import {
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { closed, editor, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const bill = testEntry({
  id: 'w1' as EntryId,
  title: 'Rent',
  amount: 1200 as MinorUnits,
  status: 'scheduled',
  occurredOn: '2026-12-05' as CivilDate,
  dueOn: '2026-12-05' as CivilDate,
  scheduleKind: 'repeating',
  repeatEvery: 1,
  repeatUnit: 'monthly',
  seriesId: 'w1',
  seriesDay: 5,
});

/** Marks the monthly bill paid and waits for the toast that holds Undo. */
async function markPaid() {
  const app = await openKeptApp('/entries/w1', entrySeed([bill]));
  const dialog = await editor('Edit entry');
  await app.user.click(within(dialog).getByRole('button', { name: 'Mark paid' }));
  await closed('Edit entry');
  await screen.findByText('Marked paid.');
  const money = () =>
    app.query('SELECT id, status, amount, occurred_on, account_id FROM entries ORDER BY id');
  const files = () => app.query('SELECT entry_id, file_name FROM entry_attachments');
  const undo = () => app.user.click(screen.getByRole('button', { name: 'Undo' }));
  return { ...app, money, files, undo };
}

describe('Undo of Mark paid', () => {
  it('is refused on the screen when the next one has a receipt, and changes nothing', async () => {
    const app = await markPaid();
    await app.write(
      'receipt',

      linkAttachmentStatement({
        id: 'at-new',
        entryId: 'w1_n1' as EntryId,
        driveFileId: 'drive-file-0001',
        fileName: 'new.jpg',
        mediaType: 'image/jpeg',
        size: 2048,
        createdAt: utcMillis(1000),
        updatedAt: utcMillis(1000),
      }),
      stampEntryStatement('w1_n1' as EntryId, utcMillis(Date.now() + 1000)),
    );
    const receipt = [{ entry_id: 'w1_n1', file_name: 'new.jpg' }];
    expect(await app.files()).toEqual(receipt);
    const before = await app.money();

    await app.undo();

    expect(
      await screen.findByText("Couldn't undo. The next one has attachments or needs attention."),
    ).toBeVisible();
    const account_id = DEFAULT_ACCOUNT_ID;
    expect(before).toMatchObject([
      { id: 'w1', status: 'posted', amount: 1200, account_id },
      { id: 'w1_n1', status: 'scheduled', amount: 1200, occurred_on: '2027-01-05', account_id },
    ]);
    expect(await app.money()).toEqual(before);
    expect(await app.files()).toEqual(receipt);
  });

  it('works without a receipt: the bill waits again and the next one is gone', async () => {
    const app = await markPaid();

    await app.undo();

    await vi.waitFor(async () => {
      expect(await app.money()).toEqual([
        {
          id: 'w1',
          status: 'scheduled',
          amount: 1200,
          occurred_on: '2026-12-05',
          account_id: DEFAULT_ACCOUNT_ID,
        },
      ]);
    });
  });
});
