/** Plan §5, the line below the table: sign-in not offered, and the Device is not tied. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, type MockInstance, vi } from 'vitest';

import type { Database } from '@/db';

import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import {
  attachmentDevice,
  type DeviceWith,
  endAttachments,
  openAttachments,
  openOf,
  previewOf,
  removeOf,
  row,
} from './helpers/attachment-screen';
import { EDITORS, IMAGE, PATHS, STORED, type StoredEditor } from './helpers/attachment-t1';
import { openApp, SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: false }));

const world = createWorld();
afterEach(() => {
  endAttachments(world);
});

/** Signed out before it ever connected, so no Account Tie was made. */
async function neverTied(editor: StoredEditor, options: DeviceWith = {}) {
  const made = await attachmentDevice(world, editor, { ...options, connect: false });
  await made.device.database.session.signOut();
  await made.device.quiet();
  return made;
}

describe.each(EDITORS)('Attachments on the %s editor, sign-in not offered', (editor) => {
  it('has no section when no file is stored', async () => {
    const made = await neverTied(editor);

    const connects: MockInstance<Database['sync']['connect']>[] = [];
    await openApp(made.device, PATHS[editor], {
      from: '/entries',
      before: () => {
        connects.push(vi.spyOn(made.device.database.sync, 'connect'));
      },
    });

    // A Transfer and a tax payment have no "More options" when no section stands under it.
    if (editor === 'entry') {
      await userEvent.click(await screen.findByRole('button', { name: /More options/ }, SLOW));
    }
    await screen.findByRole('textbox', { name: /Note/ }, SLOW);
    await waitFor(() => {
      expect(made.device.status()).toMatchObject({ ready: true, tie: null });
    });
    await made.device.quiet();
    await waitFor(() => {
      expect(connects.at(-1)?.mock.lastCall?.[0].isFetching()).toBe(0);
    }, SLOW);
    if (editor !== 'entry') {
      expect(screen.queryByRole('button', { name: /More options/ })).toBeNull();
    }
    expect(screen.queryByRole('heading', { name: 'Attachments' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add attachment' })).toBeNull();
  });

  it('shows the section for a stored file', async () => {
    const made = await neverTied(editor, { stored: STORED });

    await openAttachments(made, editor);

    expect(made.device.status().tie).toBeNull();
    await waitFor(() => {
      expect(row(IMAGE)).toBeVisible();
      expect(removeOf(IMAGE)).toBeEnabled();
      expect(openOf(IMAGE)).toBeDisabled();
      expect(previewOf(IMAGE)).toBeDisabled();
    }, SLOW);
  });
});
