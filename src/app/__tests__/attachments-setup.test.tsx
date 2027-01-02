/** Proves the shared setup of the Attachment screens (#36 story 16; plan section 6). */
import { waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import {
  type Editor,
  endAttachments,
  openAttachments,
  openOf,
  pick,
  progressOf,
  queryRow,
  removeOf,
  save,
  section,
} from './helpers/attachment-screen';

const world = createWorld();
afterEach(() => {
  endAttachments(world);
});

describe('Attachments, the shared setup', () => {
  it.each<Editor>(['entry', 'transfer', 'taxPayment'])(
    'lists the stored file by name on the %s editor',
    async (editor) => {
      await openAttachments(world, editor, { stored: [{ name: 'receipt.pdf' }] });

      expect(within(section()).getAllByRole('listitem')).toHaveLength(1);
      expect(removeOf('receipt.pdf')).not.toBeNull();
      expect(openOf('receipt.pdf')).not.toBeNull();
    },
  );

  it('stores the link of a photo that is already up when $45 is saved', async () => {
    const app = await openAttachments(world, 'entry');

    await pick(app.user, 'File', { name: 'till.png' });
    await waitFor(() => {
      expect(app.drive.files().map((file) => file.name)).toContain('till.png');
      expect(queryRow('till.png')).not.toBeNull();
      expect(progressOf('till.png')).toBeNull();
    });
    await save(app.user);

    await waitFor(async () => {
      expect((await app.read()).links).toEqual(['e1 till.png', 'other other.pdf']);
    });
    const { entries, trashed } = await app.read();
    expect(entries).toEqual([
      'e1 posted 4500 outflow default 2026-12-05 -',
      'other posted 777 outflow default 2026-11-03 -',
    ]);
    expect(trashed).toEqual([]);
  });
});
