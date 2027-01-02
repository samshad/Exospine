/** The summary of More options (plan section 8 F1, "Summary"). */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import {
  addButton,
  endAttachments,
  findRow,
  openAttachments,
  pick,
  removeOf,
} from './helpers/attachment-screen';
import { reopenMore, shutSummary, uploaded } from './helpers/attachment-t2';
import { SLOW } from './helpers/sync-screen';

const world = createWorld();
afterEach(() => {
  endAttachments(world);
});

const listRead = () =>
  waitFor(() => {
    expect(addButton()).toBeEnabled();
  }, SLOW);

describe('Attachments in the summary of More options', () => {
  it.each(['newEntry', 'entry'] as const)(
    'says nothing about attachments on %s without files',
    async (editor) => {
      const app = await openAttachments(world, editor);
      await listRead();

      expect(await shutSummary(app)).toEqual([]);
    },
  );

  it.each(['newEntry', 'entry'] as const)(
    'counts the files picked on %s and not saved yet',
    async (editor) => {
      const app = await openAttachments(world, editor);

      await pick(app.user, 'File', { name: 'one.png' });
      await uploaded(app, 'one.png');
      expect(await shutSummary(app)).toEqual(['1 attachment']);

      await reopenMore(app);
      await pick(app.user, 'File', { name: 'two.png' });
      await uploaded(app, 'two.png');
      expect(await shutSummary(app)).toEqual(['2 attachments']);
    },
  );

  it('counts the stored files less the removals not saved yet', async () => {
    const app = await openAttachments(world, 'entry', {
      stored: [{ name: 'a.pdf' }, { name: 'b.pdf' }],
    });
    expect(await shutSummary(app)).toEqual(['2 attachments']);

    async function remove(name: string) {
      await reopenMore(app);
      await findRow(name);
      const button = removeOf(name);
      expect(button).not.toBeNull();
      if (button) await app.user.click(button);
      const box = await screen.findByRole('dialog', { name: 'Remove attachment?' }, SLOW);
      await app.user.click(within(box).getByRole('button', { name: 'Remove' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'Remove attachment?' })).toBeNull();
      }, SLOW);
    }

    await remove('a.pdf');
    expect(await shutSummary(app)).toEqual(['1 attachment']);

    await remove('b.pdf');
    expect(await shutSummary(app)).toEqual([]);
    expect((await app.read()).links).toEqual(['e1 a.pdf', 'e1 b.pdf', 'other other.pdf']);
  });
});
