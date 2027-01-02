/** Attachments on a locked Entry (#36 story 33; plan section 5, first line, and section 8 F1). */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { type CategoryId, DEFAULT_ACCOUNT_ID, type EntryId } from '@/domain';

import { groceries, SAVINGS } from '../../db/__tests__/helpers/attachment-saves-rows';
import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import { createEntryStatement } from '../../db/repositories/entries-repository';
import { testTransfer } from '../../db/testing';
import {
  addButton,
  type AttachmentScreen,
  endAttachments,
  fileButton,
  findRow,
  openAttachments,
  openOf,
  photoButton,
  previewOf,
  removeOf,
} from './helpers/attachment-screen';
import { closed, listed } from './helpers/attachment-t2';
import { installmentLoanSeed } from './helpers/installment-seed';
import { SLOW } from './helpers/sync-screen';

const world = createWorld();
afterEach(() => {
  endAttachments(world);
});

const FILE = { name: 'till.png', mediaType: 'image/png' };

/** The file is listed once, can be opened and previewed, and nothing adds or removes. */
async function expectReadOnly(app: AttachmentScreen) {
  await findRow('till.png');
  await waitFor(() => {
    expect(openOf('till.png')).toHaveAttribute(
      'href',
      'https://drive.google.com/file/d/drive-at-1/view',
    );
  }, SLOW);
  expect(listed()).toHaveLength(1);
  expect(addButton()).toBeNull();
  expect(fileButton()).toBeNull();
  expect(photoButton()).toBeNull();
  expect(removeOf('till.png')).toBeNull();

  const preview = previewOf('till.png');
  expect(preview).toBeEnabled();
  if (preview) await app.user.click(preview);
  const dialog = await screen.findByRole('dialog', { name: /till\.png/ }, SLOW);
  expect(within(dialog).queryByRole('button', { name: /Remove/ })).toBeNull();
}

describe('Attachments on a locked Entry', () => {
  it('lists, opens and previews on a Closed Account, without Add or Remove', async () => {
    const onSavings = groceries({
      id: 's1' as EntryId,
      accountId: SAVINGS,
      categoryId: 'cat-groceries' as CategoryId,
    });
    const app = await openAttachments(world, 'entry', {
      stored: [{ ...FILE, entryId: 's1' }],
      more: [createEntryStatement(onSavings), closed(SAVINGS)],
      path: '/entries/s1',
    });

    await expectReadOnly(app);
  });

  // `g1` of the shared setup goes to Savings; `g2` leaves it.
  it.each([
    { half: 'From', group: 'g2', opened: 'out' },
    { half: 'From', group: 'g2', opened: 'in' },
    { half: 'To', group: 'g1', opened: 'out' },
    { half: 'To', group: 'g1', opened: 'in' },
  ])(
    'does the same on a Transfer whose $half half is on a Closed Account, opened at $group-$opened',
    async ({ group, opened }) => {
      const fromSavings = testTransfer('g2', SAVINGS, DEFAULT_ACCOUNT_ID, {
        amount: groceries().amount,
        occurredOn: groceries().occurredOn,
      }).map(createEntryStatement);
      const app = await openAttachments(world, 'transfer', {
        stored: [{ ...FILE, entryId: `${group}-out` }],
        more: [...(group === 'g2' ? fromSavings : []), closed(SAVINGS)],
        path: `/entries/${group}-${opened}`,
      });

      await expectReadOnly(app);
    },
  );

  it('does the same on a waiting Installment of a Loan', async () => {
    const app = await openAttachments(world, 'entry', {
      stored: [{ ...FILE, entryId: 'i2' }],
      more: installmentLoanSeed(),
      path: '/entries/i2',
    });

    await expectReadOnly(app);
  });
});
