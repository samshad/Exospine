/** A copy starts without Attachments (#36 story 34; plan section 2). */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import {
  addButton,
  endAttachments,
  findRow,
  openAttachments,
  openMoreOptions,
  pick,
  save,
} from './helpers/attachment-screen';
import { listed, uploaded } from './helpers/attachment-t2';
import { SLOW } from './helpers/sync-screen';

const world = createWorld();
afterEach(() => {
  endAttachments(world);
});

describe('Attachments and copies', () => {
  it.each([
    { what: 'an Entry', editor: 'entry' as const, owner: 'e1', copies: 2 },
    // The Transfer seed holds e1 and both halves, all $45.00; its copy adds two.
    { what: 'a Transfer', editor: 'transfer' as const, owner: 'g1-out', copies: 5 },
  ])(
    'Duplicate of $what has none, and saving it leaves the original links',
    async ({ editor, owner, copies }) => {
      const app = await openAttachments(world, editor, { stored: [{ name: 'receipt.pdf' }] });

      await app.user.click(screen.getByRole('button', { name: 'Duplicate' }));
      const fresh = await screen.findByRole('dialog', { name: 'New entry' }, SLOW);
      await openMoreOptions(app.user);
      await waitFor(() => {
        expect(addButton()).toBeEnabled();
      }, SLOW);
      expect(within(fresh).queryByText('receipt.pdf')).toBeNull();
      expect(listed()).toHaveLength(0);
      await save(app.user);

      await waitFor(async () => {
        const same = (await app.read()).entries.filter((line) => line.includes(' 4500 '));
        expect(same).toHaveLength(copies);
      }, SLOW);
      const { links, removed, trashed } = await app.read();
      expect(links).toEqual([`${owner} receipt.pdf`, 'other other.pdf'].sort());
      expect(removed).toEqual([]);
      expect(trashed).toEqual([]);
    },
  );

  it('"Save & add another" starts empty, and the first Entry has its one link', async () => {
    const app = await openAttachments(world, 'newEntry');
    await app.user.type(screen.getByLabelText('Amount'), '12');
    await app.user.click(screen.getByRole('button', { name: 'Groceries' }));
    await pick(app.user, 'File', { name: 'first.png' });
    await uploaded(app, 'first.png');

    await app.user.click(screen.getByRole('button', { name: 'Save & add another' }));

    await waitFor(() => {
      expect(screen.getByLabelText('Amount')).toHaveValue('');
    }, SLOW);
    await openMoreOptions(app.user);
    await waitFor(() => {
      expect(addButton() ?? screen.queryByRole('button', { name: 'File' })).toBeEnabled();
    }, SLOW);
    expect(screen.queryByText('first.png')).toBeNull();
    expect(listed()).toHaveLength(0);

    await waitFor(async () => {
      expect((await app.read()).links).toHaveLength(2);
    }, SLOW);
    const { entries, links, trashed } = await app.read();
    const firstId = entries.find((line) => line.includes(' 1200 '))?.split(' ')[0] ?? '';
    expect(links).toEqual([`${firstId} first.png`, 'other other.pdf'].sort());
    expect(trashed).toEqual([]);

    await app.router.navigate(`/entries/${firstId}`);
    await screen.findByRole('dialog', { name: 'Edit entry' }, SLOW);
    await openMoreOptions(app.user);
    await findRow('first.png');
    expect(listed()).toHaveLength(1);
  });
});
