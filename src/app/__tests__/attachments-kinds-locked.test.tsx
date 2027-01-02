/** Attachments on a locked Entry (#36 story 33; plan section 5, first line, and section 8 F1). */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { createWorld } from '../../db/__tests__/helpers/sync-devices';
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
import { CASH_ID, closed, listed, SAVINGS_ID } from './helpers/attachment-t2';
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
    const app = await openAttachments(world, 'entry', {
      stored: [FILE],
      more: [closed(CASH_ID)],
    });

    await expectReadOnly(app);
  });

  it.each([
    { half: 'From', account: CASH_ID, path: '/entries/g1-out' },
    { half: 'From', account: CASH_ID, path: '/entries/g1-in' },
    { half: 'To', account: SAVINGS_ID, path: '/entries/g1-out' },
    { half: 'To', account: SAVINGS_ID, path: '/entries/g1-in' },
  ])(
    'does the same on a Transfer whose $half half is on a Closed Account, opened at $path',
    async ({ account, path }) => {
      const app = await openAttachments(world, 'transfer', {
        stored: [FILE],
        more: [closed(account)],
        path,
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
